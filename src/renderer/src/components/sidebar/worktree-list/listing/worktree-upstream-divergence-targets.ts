import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { GitUpstreamStatus } from '../../../../../../shared/git/status/git-status-types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { GitPushTarget, Worktree } from '../../../../../../shared/worktree/types'
import {
  selectProjectUncommittedProbeTargets,
  type ProjectUncommittedProbeTarget
} from './project-uncommitted-changes-targets'

export type WorktreeUpstreamDivergenceTarget = ProjectUncommittedProbeTarget & {
  pushTarget?: GitPushTarget
}

/** Worktrees whose sidebar card shows ahead/behind counts against their remote-tracking
 *  branch: local git worktrees except bare ones. Unlike the base line, the primary checkout
 *  counts too ("main is behind origin/main"). Same host scoping as the dirty sweep. */
export function selectUpstreamDivergenceTargets(args: {
  worktrees: readonly Pick<Worktree, 'id' | 'path' | 'repoId' | 'isBare' | 'pushTarget'>[]
  repoMap: ReadonlyMap<string, Pick<Repo, 'kind' | 'connectionId'>>
  getExecutionHostId: (worktreeId: string) => ExecutionHostId | null
}): WorktreeUpstreamDivergenceTarget[] {
  const byId = new Map(args.worktrees.map((worktree) => [worktree.id, worktree]))
  return selectProjectUncommittedProbeTargets({
    worktrees: args.worktrees.filter((worktree) => !worktree.isBare),
    repoMap: args.repoMap,
    getExecutionHostId: args.getExecutionHostId
  }).map((target) => {
    const pushTarget = byId.get(target.worktreeId)?.pushTarget
    return pushTarget ? { ...target, pushTarget } : target
  })
}

/**
 * Picks the newer of the sweep's status and the store's (written by Source Control, push,
 * pull and fetch). A store entry whose object changed since the sweep started is newer;
 * an unchanged one may be hours old, so the sweep wins.
 */
export function mergeUpstreamStatuses(args: {
  swept: ReadonlyMap<string, GitUpstreamStatus>
  store: Readonly<Record<string, GitUpstreamStatus>>
  storeAtSweepStart: Readonly<Record<string, GitUpstreamStatus>>
}): ReadonlyMap<string, GitUpstreamStatus> {
  let merged: Map<string, GitUpstreamStatus> | null = null
  for (const [worktreeId, sweptStatus] of args.swept) {
    const stored = args.store[worktreeId]
    if (stored && stored !== sweptStatus && stored !== args.storeAtSweepStart[worktreeId]) {
      merged ??= new Map(args.swept)
      merged.set(worktreeId, stored)
    }
  }
  return merged ?? args.swept
}

/** Repos with at least one worktree ahead of or behind its remote-tracking branch. */
export function aggregateUpstreamDivergentRepoIds(
  worktrees: readonly Pick<Worktree, 'id' | 'repoId'>[],
  upstreamStatusByWorktreeId: ReadonlyMap<string, GitUpstreamStatus>
): ReadonlySet<string> {
  const repoIds = new Set<string>()
  for (const worktree of worktrees) {
    const status = upstreamStatusByWorktreeId.get(worktree.id)
    if (status?.hasUpstream && (status.ahead > 0 || status.behind > 0)) {
      repoIds.add(worktree.repoId)
    }
  }
  return repoIds
}
