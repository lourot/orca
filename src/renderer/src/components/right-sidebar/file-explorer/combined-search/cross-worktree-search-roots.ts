import {
  getRepoExecutionHostId,
  getWorktreeExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import { normalizeRuntimePathForComparison } from '../../../../../../shared/file-access/cross-platform-path'
import { isGitRepoKind } from '../../../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import { getRepoMainWorktreeId } from '../../../../../../shared/worktree/id'
import type { Worktree } from '../../../../../../shared/worktree/types'
import type { SearchResult } from '../../../../../../shared/file-search/code-search-types'
import type { FileSearchResultOwner } from '@/lib/files/search/file-search-result-owner'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { buildSearchRows, type SearchRow } from '../content-search/search-rows'

export type FileSearchScope = 'current' | 'all-primary' | 'all-worktrees'
export type CrossWorktreeSearchScope = Exclude<FileSearchScope, 'current'>

export type FileSearchRoot = {
  id: string
  worktreeId: string
  repoId: string
  path: string
  repoName: string
  worktreeName: string
  executionHostId: ExecutionHostId
}

export type FileSearchResultGroup = {
  id: string
  label: string
  detail: string
  owner: FileSearchResultOwner
  result: SearchResult
}

export type CrossWorktreeSearchResult = {
  groups: FileSearchResultGroup[]
  /** All groups flattened, in the shape the combined search counts and announces. */
  summary: SearchResult
  unavailableRootCount: number
}

type FileSearchCatalogState = {
  repos: readonly Repo[]
  worktreesByRepo: Record<string, readonly Worktree[]>
}

// Why local only: a broad scan of every remote host would be slow and cross trust boundaries.
function isLocalGitRepo(repo: Repo): boolean {
  return isGitRepoKind(repo) && getRepoExecutionHostId(repo) === LOCAL_EXECUTION_HOST_ID
}

function rootFromRepo(repo: Repo): FileSearchRoot {
  return {
    id: `repo:${repo.id}`,
    worktreeId: getRepoMainWorktreeId(repo),
    repoId: repo.id,
    path: repo.path,
    repoName: repo.displayName,
    worktreeName: repo.displayName,
    executionHostId: getWorktreeExecutionHostId({ hostId: undefined }, repo)
  }
}

function rootFromWorktree(worktree: Worktree, repo: Repo): FileSearchRoot {
  return {
    id: `worktree:${worktree.id}`,
    worktreeId: worktree.id,
    repoId: repo.id,
    path: worktree.path,
    repoName: repo.displayName,
    worktreeName: worktree.displayName || worktree.path,
    executionHostId: getWorktreeExecutionHostId(worktree, repo)
  }
}

function sortRoots(left: FileSearchRoot, right: FileSearchRoot): number {
  return (
    left.repoName.localeCompare(right.repoName) ||
    left.worktreeName.localeCompare(right.worktreeName) ||
    left.path.localeCompare(right.path)
  )
}

function deduplicateRoots(roots: readonly FileSearchRoot[]): FileSearchRoot[] {
  const seenPaths = new Set<string>()
  const result: FileSearchRoot[] = []
  for (const root of roots) {
    const pathKey = normalizeRuntimePathForComparison(root.path)
    if (!seenPaths.has(pathKey)) {
      seenPaths.add(pathKey)
      result.push(root)
    }
  }
  return result.sort(sortRoots)
}

/** Registered local Git checkouts for a cross-worktree scope; never unrelated folders on disk. */
export function getFileSearchRoots(
  scope: CrossWorktreeSearchScope,
  state: FileSearchCatalogState
): FileSearchRoot[] {
  const worktreesByRepo: FileSearchCatalogState['worktreesByRepo'] = selectWorktreesByRepo(state)
  const localRepos = state.repos.filter(isLocalGitRepo)
  if (scope === 'all-primary') {
    return deduplicateRoots(localRepos.map(rootFromRepo))
  }
  const roots: FileSearchRoot[] = []
  for (const repo of localRepos) {
    const localWorktrees = (worktreesByRepo[repo.id] ?? []).filter(
      (worktree) => (worktree.hostId ?? getRepoExecutionHostId(repo)) === LOCAL_EXECUTION_HOST_ID
    )
    roots.push(...localWorktrees.map((worktree) => rootFromWorktree(worktree, repo)))
    const repoPath = normalizeRuntimePathForComparison(repo.path)
    if (
      !localWorktrees.some(
        (worktree) => normalizeRuntimePathForComparison(worktree.path) === repoPath
      )
    ) {
      roots.push(rootFromRepo(repo))
    }
  }
  return deduplicateRoots(roots)
}

// Why: each root is a recursive OS watch; Linux inotify spends one watch per subdirectory.
export const FILE_SEARCH_MAX_WATCHED_ROOTS = 32

/** Roots to watch for a cross-worktree result: those with matches first, then the rest, capped. */
export function selectWatchedFileSearchRoots(
  roots: readonly FileSearchRoot[],
  matchedRootIds: ReadonlySet<string>,
  max = FILE_SEARCH_MAX_WATCHED_ROOTS
): FileSearchRoot[] {
  const matched = roots.filter((root) => matchedRootIds.has(root.id))
  const unmatched = roots.filter((root) => !matchedRootIds.has(root.id))
  return [...matched, ...unmatched].slice(0, max)
}

/** One heading per worktree, then its file and match rows carrying the owner that opens them. */
export function buildGroupedSearchRows(
  groups: readonly FileSearchResultGroup[],
  collapsedFiles: ReadonlySet<string>
): SearchRow[] {
  const rows: SearchRow[] = []
  for (const group of groups) {
    rows.push({ type: 'scope', id: group.id, label: group.label, detail: group.detail })
    // File paths are absolute, so they stay unique as collapse keys across worktrees.
    for (const row of buildSearchRows(group.result, collapsedFiles)) {
      rows.push(row.type === 'scope' ? row : { ...row, owner: group.owner })
    }
  }
  return rows
}
