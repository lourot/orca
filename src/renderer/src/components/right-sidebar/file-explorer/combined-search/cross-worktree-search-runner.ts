import { createFileSearchResultOwner } from '@/lib/files/search/file-search-result-owner'
import { runtimeTargetForWorkspaceOwner } from '@/lib/workspace/ownership/resolve-owner'
import { getRuntimeFileSearchRejectedField } from '@/runtime/files/search/runtime-file-search-bounds'
import { searchRuntimeFiles } from '@/runtime/files/search/runtime-file-search-client'
import { useAppStore } from '@/store/index'
import { mapWithConcurrency } from '../../../../../../shared/concurrency/map-with-concurrency'
import type { SearchOptions } from '../../../../../../shared/file-search/code-search-types'
import { getTextSearchTooLongMessage } from '../content-search/useFileSearchRunner'
import {
  getFileSearchRoots,
  type CrossWorktreeSearchResult,
  type FileSearchResultGroup,
  type FileSearchRoot
} from './cross-worktree-search-roots'
import {
  beginCrossWorktreeSearch,
  commitCrossWorktreeSearch,
  getCrossWorktreeSearchSession,
  updateCrossWorktreeSearchSession
} from './cross-worktree-search-session'

export const CROSS_WORKTREE_SEARCH_MAX_RESULTS = 2000
export const CROSS_WORKTREE_SEARCH_CONCURRENCY = 4
const SEARCH_DEBOUNCE_MS = 300

export type CrossWorktreeSearchOptions = Pick<
  SearchOptions,
  'caseSensitive' | 'wholeWord' | 'useRegex' | 'includePattern' | 'excludePattern'
>

// Why module state: a search outlives the field, which remounts when a result opens another worktree.
let latestSearchId = 0
let searchTimer: ReturnType<typeof setTimeout> | null = null
let searchController: AbortController | null = null

function stopInFlightSearch(): void {
  searchController?.abort()
  searchController = null
  if (searchTimer !== null) {
    clearTimeout(searchTimer)
    searchTimer = null
  }
}

export function cancelCrossWorktreeSearch(): void {
  latestSearchId += 1
  stopInFlightSearch()
  if (getCrossWorktreeSearchSession().loading) {
    updateCrossWorktreeSearchSession({ loading: false })
  }
}

/** Searches every root of the session's scope; the roots are read when the debounce fires. */
export function runCrossWorktreeSearch(query: string, options: CrossWorktreeSearchOptions): void {
  latestSearchId += 1
  const searchId = latestSearchId
  stopInFlightSearch()
  beginCrossWorktreeSearch(query)
  searchTimer = setTimeout(() => {
    searchTimer = null
    void searchRoots(searchId, query, {
      caseSensitive: options.caseSensitive,
      wholeWord: options.wholeWord,
      useRegex: options.useRegex,
      includePattern: options.includePattern || undefined,
      excludePattern: options.excludePattern || undefined
    })
  }, SEARCH_DEBOUNCE_MS)
}

async function searchRoots(
  searchId: number,
  query: string,
  options: CrossWorktreeSearchOptions
): Promise<void> {
  const rejectedField = getRuntimeFileSearchRejectedField({ query, ...options })
  if (rejectedField) {
    commitCrossWorktreeSearch(null, getTextSearchTooLongMessage(rejectedField))
    return
  }
  const { scope } = getCrossWorktreeSearchSession()
  if (scope === 'current') {
    updateCrossWorktreeSearchSession({ loading: false })
    return
  }
  const state = useAppStore.getState()
  const roots = getFileSearchRoots(scope, state)
  const perRootMaxResults = Math.max(
    1,
    Math.floor(CROSS_WORKTREE_SEARCH_MAX_RESULTS / Math.max(1, roots.length))
  )
  const controller = new AbortController()
  searchController = controller
  let unavailableRootCount = 0

  const searchRoot = async (root: FileSearchRoot): Promise<FileSearchResultGroup | null> => {
    const target = runtimeTargetForWorkspaceOwner(state, {
      workspaceId: root.worktreeId,
      hostId: root.executionHostId
    })
    // A root whose owner the rows cannot place is skipped; guessing would read the wrong host.
    if (!target) {
      unavailableRootCount += 1
      return null
    }
    const owner = createFileSearchResultOwner(
      root.worktreeId,
      target.kind === 'environment' ? target.environmentId : null,
      { rootPath: root.path, executionHostId: root.executionHostId }
    )
    try {
      const result = await searchRuntimeFiles(
        { target, worktreeId: root.worktreeId, worktreePath: root.path, connectionId: undefined },
        { query, rootPath: root.path, ...options, maxResults: perRootMaxResults },
        controller.signal
      )
      return result.files.length > 0
        ? { id: root.id, label: root.worktreeName, detail: root.repoName, owner, result }
        : null
    } catch {
      unavailableRootCount += 1
      return null
    }
  }

  const found = await mapWithConcurrency(roots, CROSS_WORKTREE_SEARCH_CONCURRENCY, searchRoot)
  if (searchController === controller) {
    searchController = null
  }
  if (latestSearchId !== searchId || controller.signal.aborted) {
    return
  }
  const groups = found
    .filter((group): group is FileSearchResultGroup => group !== null)
    .sort(
      (left, right) =>
        left.detail.localeCompare(right.detail) || left.label.localeCompare(right.label)
    )
  const result: CrossWorktreeSearchResult = {
    groups,
    summary: {
      files: groups.flatMap((group) => group.result.files),
      totalMatches: groups.reduce((total, group) => total + group.result.totalMatches, 0),
      truncated: groups.some((group) => group.result.truncated)
    },
    unavailableRootCount
  }
  commitCrossWorktreeSearch(result)
}
