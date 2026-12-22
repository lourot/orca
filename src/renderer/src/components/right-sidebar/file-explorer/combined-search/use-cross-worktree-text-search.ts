import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useAppStore } from '@/store/index'
import { activateFileSearchResultOwner } from '@/lib/file-search-result-activation'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { openMatchResult } from '../content-search/search-match-open'
import { isTextSearchQuery } from '../content-search/useFileSearchRunner'
import type { CombinedSearchRow } from './combined-search-rows'
import {
  buildGroupedSearchRows,
  getFileSearchRoots,
  type FileSearchScope
} from './cross-worktree-search-roots'
import { cancelCrossWorktreeSearch, runCrossWorktreeSearch } from './cross-worktree-search-runner'
import {
  getCrossWorktreeSearchSession,
  toggleCrossWorktreeCollapsedFile,
  updateCrossWorktreeSearchSession,
  useCrossWorktreeSearchSession
} from './cross-worktree-search-session'
import type { CrossWorktreeSearchBarProps } from './CrossWorktreeSearchBar'
import type { useCombinedTextResults } from './use-combined-text-results'
import type { useCombinedSearchTextIntent } from './use-combined-search-text-intent'
import { useSearchResultsStaleWatch } from './use-search-results-stale-watch'

type TextResults = ReturnType<typeof useCombinedTextResults>

// Why module refs: opening a result switches worktree, which unmounts the field before the reveal frames run.
const revealRafRef: { current: number | null } = { current: null }
const revealInnerRafRef: { current: number | null } = { current: null }

function readSearchOptions(activeWorktreeId: string | null) {
  const stored = activeWorktreeId
    ? useAppStore.getState().fileSearchStateByWorktree[activeWorktreeId]
    : undefined
  return {
    caseSensitive: stored?.caseSensitive ?? false,
    wholeWord: stored?.wholeWord ?? false,
    useRegex: stored?.useRegex ?? false,
    includePattern: stored?.includePattern ?? '',
    excludePattern: stored?.excludePattern ?? ''
  }
}

/**
 * Lets the combined search's text half span every local worktree. Under the current scope it passes
 * the single-worktree results through and only adds the stale-results watch.
 */
export function useCrossWorktreeTextSearch(
  text: TextResults,
  {
    activeWorktreeId,
    worktreePath,
    query,
    seedRequestId,
    textIntent
  }: {
    activeWorktreeId: string | null
    worktreePath: string | null
    query: string
    seedRequestId: number | undefined
    /** The single-worktree text intent, whose actions this routes by scope. */
    textIntent: Pick<
      ReturnType<typeof useCombinedSearchTextIntent>,
      | 'editGeneration'
      | 'textLatch'
      | 'retireLatch'
      | 'onSearchText'
      | 'rerunAfterOptionWrite'
      | 'settledGeneration'
    >
  }
): TextResults & {
  onSearchText: () => void
  rerunAfterOptionWrite: () => void
  settledGeneration: number
  /** Opens a cross-worktree row; false leaves the row to the single-worktree handler. */
  openCrossWorktreeRow: (row: CombinedSearchRow) => boolean
  crossWorktreeBar: CrossWorktreeSearchBarProps
} {
  const {
    editGeneration,
    textLatch,
    retireLatch,
    onSearchText: onSearchCurrentText,
    rerunAfterOptionWrite: rerunCurrentAfterOptionWrite,
    settledGeneration: currentSettledGeneration
  } = textIntent
  const session = useCrossWorktreeSearchSession()
  const scope = session.scope
  const isCrossWorktree = scope !== 'current'
  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore((s) => selectWorktreesByRepo(s))
  const roots = useMemo(
    () => (isCrossWorktree ? getFileSearchRoots(scope, { repos, worktreesByRepo }) : []),
    [isCrossWorktree, repos, scope, worktreesByRepo]
  )
  const latched = isCrossWorktree && session.searchedQuery === query && isTextSearchQuery(query)
  const queryRef = useRef(query)
  queryRef.current = query

  const searchCrossWorktree = useCallback(() => {
    const value = queryRef.current
    if (isTextSearchQuery(value)) {
      runCrossWorktreeSearch(value, readSearchOptions(activeWorktreeId))
    }
  }, [activeWorktreeId])
  const onSearchText = isCrossWorktree ? searchCrossWorktree : onSearchCurrentText
  const rerunAfterOptionWrite = useCallback(() => {
    if (getCrossWorktreeSearchSession().scope === 'current') {
      rerunCurrentAfterOptionWrite()
    } else if (getCrossWorktreeSearchSession().searchedQuery === queryRef.current) {
      searchCrossWorktree()
    }
  }, [rerunCurrentAfterOptionWrite, searchCrossWorktree])

  const clearCrossWorktreeResults = useCallback(() => {
    cancelCrossWorktreeSearch()
    updateCrossWorktreeSearchSession({
      searchedQuery: null,
      results: null,
      notice: null,
      staleResults: null,
      collapsedFiles: new Set()
    })
  }, [])
  const onScopeChange = useCallback(
    (next: FileSearchScope) => {
      const current = getCrossWorktreeSearchSession()
      if (next === current.scope) {
        return
      }
      const value = queryRef.current
      // Text intent carries over, so the new scope shows results for the same query at once.
      const wasSearching = current.scope === 'current' ? textLatch : current.searchedQuery === value
      clearCrossWorktreeResults()
      updateCrossWorktreeSearchSession({ scope: next, draft: value })
      if (next === 'current') {
        if (wasSearching) {
          onSearchCurrentText()
        }
        return
      }
      retireLatch()
      if (wasSearching) {
        searchCrossWorktree()
      }
    },
    [clearCrossWorktreeResults, onSearchCurrentText, retireLatch, searchCrossWorktree, textLatch]
  )

  // A Find in Folder or search-selection seed targets one worktree, so it returns to that scope.
  const seenSeed = useRef(seedRequestId)
  useEffect(() => {
    if (seenSeed.current !== seedRequestId && seedRequestId !== undefined) {
      if (getCrossWorktreeSearchSession().scope !== 'current') {
        clearCrossWorktreeResults()
        updateCrossWorktreeSearchSession({ scope: 'current' })
      }
    }
    seenSeed.current = seedRequestId
  }, [clearCrossWorktreeResults, seedRequestId])
  // Editing retires text intent, as it does for the current worktree.
  const seenEdit = useRef(editGeneration)
  useEffect(() => {
    if (seenEdit.current !== editGeneration && isCrossWorktree) {
      clearCrossWorktreeResults()
    }
    seenEdit.current = editGeneration
  }, [clearCrossWorktreeResults, editGeneration, isCrossWorktree])
  useEffect(() => {
    if (isCrossWorktree) {
      if (getCrossWorktreeSearchSession().draft !== query) {
        updateCrossWorktreeSearchSession({ draft: query })
      }
      if (!query.trim() && getCrossWorktreeSearchSession().searchedQuery !== null) {
        clearCrossWorktreeResults()
      }
    }
  }, [clearCrossWorktreeResults, isCrossWorktree, query])

  const groupedRows = useMemo(
    () =>
      latched && session.results
        ? buildGroupedSearchRows(session.results.groups, session.collapsedFiles)
        : [],
    [latched, session.collapsedFiles, session.results]
  )
  const crossResult = latched ? (session.results?.summary ?? null) : null
  const crossText: TextResults = {
    deferredResults: { results: crossResult, owner: null, query: session.searchedQuery ?? '' },
    deferredIsLive: crossResult !== null,
    deferredLagging: false,
    textQueryActive: latched,
    textRows: groupedRows,
    textError: null,
    textNotice: latched ? session.notice : null,
    textPending: latched && session.loading
  }
  const shownText = isCrossWorktree ? crossText : text

  const openCrossWorktreeRow = useCallback((row: CombinedSearchRow) => {
    if (getCrossWorktreeSearchSession().scope === 'current') {
      return false
    }
    if (row.type === 'file') {
      toggleCrossWorktreeCollapsedFile(row.fileResult.filePath)
      return true
    }
    if (row.type !== 'match' || !row.owner) {
      return row.type === 'scope'
    }
    activateFileSearchResultOwner(row.owner)
    const { openFile, setPendingEditorReveal } = useAppStore.getState()
    openMatchResult({
      resultOwner: row.owner,
      fileResult: row.fileResult,
      match: row.match,
      openFile,
      setPendingEditorReveal,
      revealRafRef,
      revealInnerRafRef
    })
    return true
  }, [])

  const { stale, untrackedRootCount } = useSearchResultsStaleWatch({
    activeWorktreeId,
    worktreePath,
    session,
    roots,
    currentResults: text.deferredIsLive ? text.deferredResults.results : null,
    currentOwner: text.deferredIsLive ? text.deferredResults.owner : null,
    currentPending: text.textPending
  })
  const resultsShown =
    shownText.deferredIsLive && shownText.deferredResults.results !== null && !shownText.textPending

  return {
    ...shownText,
    onSearchText,
    rerunAfterOptionWrite,
    settledGeneration: isCrossWorktree ? session.generation : currentSettledGeneration,
    openCrossWorktreeRow,
    crossWorktreeBar: {
      scope,
      onScopeChange,
      stale: resultsShown && stale,
      onRefresh: onSearchText,
      unavailableRootCount:
        isCrossWorktree && resultsShown ? (session.results?.unavailableRootCount ?? 0) : 0,
      untrackedRootCount: resultsShown ? untrackedRootCount : 0
    }
  }
}
