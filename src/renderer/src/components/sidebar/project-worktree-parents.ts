import type { Repo } from '../../../../shared/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'
import type { WorktreeLineage } from '../../../../shared/worktree/lineage-types'
import {
  getRepoExecutionHostId,
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host'
import { getWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import { getCyclicLineageChildKeys } from '../../../../shared/resolved-worktree-lineage'
import {
  getSidebarLineageParentsByIdentity,
  getSidebarWorktreeLineage
} from '../../../../shared/sidebar-list/worktree-lineage-projection'
import { createHostScopedRepoOf } from '../../../../shared/sidebar-list/sidebar-feed-index'
import {
  buildProjectGroupingIndex,
  getProjectGroupingForRepo,
  type ProjectSectionModel
} from '../../../../shared/project-section-grouping'
import { isFullGitCommitOid } from '../../../../shared/source-control-base-ref-resolution'

/** Default-base lookups and branch candidates share the execution host, never just a repo id. */
export function projectBaseRefKey(hostId: ExecutionHostId, repoId: string): string {
  return `${hostId}\0${repoId}`
}

/** Display parents only: an explicit Orca parent wins, then the followed local branch, then an inferred Orca parent. */
export function buildProjectWorktreeParents(args: {
  worktrees: readonly Worktree[]
  repos: readonly Repo[]
  lineageById: Readonly<Record<string, WorktreeLineage>>
  projectGrouping?: ProjectSectionModel
  defaultHostId: ExecutionHostId
  defaultBaseRefs?: ReadonlyMap<string, string | null>
  localBranchRefs?: ReadonlyMap<string, ReadonlySet<string>>
}): ReadonlyMap<string, Worktree> {
  const rows = args.worktrees.filter((row) => !row.isArchived)
  const byIdentity = new Map(rows.map((row) => [getWorktreeHostIdentity(row), row]))
  const repoMap = new Map(args.repos.map((repo) => [repo.id, repo]))
  const repoOf = createHostScopedRepoOf(args.repos, repoMap)
  const projectIndex = buildProjectGroupingIndex(args.projectGrouping)
  const hostOf = (row: Worktree) => {
    const repo = repoOf(row)
    return repo ? getWorktreeExecutionHostId(row, repo, getRepoExecutionHostId(repo)) : null
  }
  const sectionOf = (row: Worktree) =>
    getProjectGroupingForRepo(row.repoId, repoMap, projectIndex).key
  const branchOwners = new Map<string, Worktree[]>()
  for (const row of rows) {
    const host = hostOf(row)
    if (!host || row.isBare || !row.branch.startsWith('refs/heads/')) {
      continue
    }
    const key = `${projectBaseRefKey(host, row.repoId)}\0${row.branch.slice(11)}`
    const owners = branchOwners.get(key) ?? []
    owners.push(row)
    branchOwners.set(key, owners)
  }
  const orcaParents = getSidebarLineageParentsByIdentity(args.lineageById, byIdentity)
  const parents = new Map<string, Worktree>()
  for (const row of rows) {
    const host = hostOf(row)
    const repo = repoOf(row)
    if (!host || !repo) {
      continue
    }
    const pinned = row.baseRef?.trim()
    const base =
      (pinned && !isFullGitCommitOid(pinned) ? pinned : null) ||
      repo.worktreeBaseRef?.trim() ||
      args.defaultBaseRefs?.get(projectBaseRefKey(host, repo.id))
    const branch = base?.startsWith('refs/heads/') ? base.slice(11) : base
    const localNameConfirmed =
      base?.startsWith('refs/heads/') ||
      !branch?.includes('/') ||
      args.localBranchRefs?.get(projectBaseRefKey(host, repo.id))?.has(branch)
    const owners =
      branch &&
      localNameConfirmed &&
      !branch.startsWith('refs/') &&
      !row.isBare &&
      !row.isMainWorktree
        ? branchOwners.get(`${projectBaseRefKey(host, repo.id)}\0${branch}`)
        : undefined
    const gitParent = owners?.length === 1 ? owners[0] : undefined
    const identity = getWorktreeHostIdentity(row)
    const orcaParent = orcaParents.get(identity)
    const displayable = (candidate: Worktree | undefined) =>
      candidate &&
      candidate !== row &&
      hostOf(candidate) === host &&
      sectionOf(candidate) === sectionOf(row)
        ? candidate
        : undefined
    const explicitOrcaParent =
      getSidebarWorktreeLineage(row, args.lineageById)?.capture.confidence === 'explicit'
        ? displayable(orcaParent)
        : undefined
    const displayParent = explicitOrcaParent ?? displayable(gitParent) ?? displayable(orcaParent)
    if (displayParent) {
      parents.set(identity, displayParent)
    }
  }
  const cycles = getCyclicLineageChildKeys(
    new Map([...parents].map(([child, parent]) => [child, getWorktreeHostIdentity(parent)]))
  )
  for (const identity of cycles) {
    parents.delete(identity)
  }
  return parents
}
