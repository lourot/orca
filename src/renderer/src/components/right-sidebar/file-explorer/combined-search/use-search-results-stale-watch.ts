import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '@/store/index'
import type { FileSearchResultOwner } from '@/lib/files/search/file-search-result-owner'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { ORCA_WORKTREE_FILE_CHANGE_EVENT } from '@/runtime/files/watching/worktree-file-change-event'
import type { SearchResult } from '../../../../../../shared/file-search/code-search-types'
import { shouldRefreshGitStatusForFileChange } from '../../source-control/sync/git-status-file-watch-refresh'
import { selectWatchedFileSearchRoots, type FileSearchRoot } from './cross-worktree-search-roots'
import {
  noteCrossWorktreeFileChange,
  retainCrossWorktreeSearchView,
  type CrossWorktreeSearchSession
} from './cross-worktree-search-session'

/** Tracks whether shown text results may no longer match disk, in either search scope. */
export function useSearchResultsStaleWatch({
  activeWorktreeId,
  worktreePath,
  session,
  roots,
  currentResults,
  currentOwner,
  currentPending
}: {
  activeWorktreeId: string | null
  worktreePath: string | null
  session: CrossWorktreeSearchSession
  /** Roots of the cross-worktree scope; empty under the current scope. */
  roots: readonly FileSearchRoot[]
  /** Current-scope results on screen, and the owner and pending state that produced them. */
  currentResults: SearchResult | null
  currentOwner: FileSearchResultOwner | null
  currentPending: boolean
}): { stale: boolean; untrackedRootCount: number } {
  const isCrossWorktree = session.scope !== 'current'
  // The field is mounted only while Explorer is the shown tab.
  const visible = useAppStore((s) => s.rightSidebarOpen)
  const activeRuntimeEnvironmentId = useAppStore((s) =>
    runtimeEnvironmentIdOrLocalUnlessTwin(s, activeWorktreeId)
  )
  const setWatchWorktreeIds = useAppStore((s) => s.setFileSearchWatchWorktreeIds)
  const [staleCurrentResults, setStaleCurrentResults] = useState<SearchResult | null>(null)
  const currentResultsRef = useRef(currentResults)
  currentResultsRef.current = currentResults
  const currentPendingRef = useRef(currentPending)
  currentPendingRef.current = currentPending
  const changedDuringSearchRef = useRef(false)

  const crossWatching = isCrossWorktree && visible && (session.results !== null || session.loading)
  const watchedRoots = useMemo(
    () =>
      crossWatching
        ? selectWatchedFileSearchRoots(
            roots,
            new Set(session.results?.groups.map((group) => group.id))
          )
        : [],
    [crossWatching, roots, session.results]
  )
  useEffect(() => (crossWatching ? retainCrossWorktreeSearchView() : undefined), [crossWatching])
  useEffect(() => {
    if (crossWatching) {
      setWatchWorktreeIds(watchedRoots.map((root) => root.worktreeId))
    }
  }, [crossWatching, setWatchWorktreeIds, watchedRoots])

  // Why: nothing listens while the field is unmounted or hidden, so kept results can't be trusted on return.
  // Marking on show (not on hide) stays idempotent under StrictMode's double-run effects.
  useEffect(() => {
    if (visible && currentResultsRef.current) {
      setStaleCurrentResults(currentResultsRef.current)
    }
  }, [visible])

  // Why: a finished search shows fresh results, so a change seen while it ran is applied afterwards.
  useEffect(() => {
    if (currentPending) {
      changedDuringSearchRef.current = false
    } else if (changedDuringSearchRef.current) {
      changedDuringSearchRef.current = false
      setStaleCurrentResults(currentResultsRef.current)
    }
  }, [currentPending])

  const currentWatching = !isCrossWorktree && visible && (currentResults !== null || currentPending)
  const currentRootPath = currentOwner?.rootPath ?? worktreePath
  const currentRuntimeEnvironmentId = currentOwner
    ? currentOwner.runtimeEnvironmentId
    : activeRuntimeEnvironmentId
  useEffect(() => {
    const rootPaths = crossWatching
      ? watchedRoots.map((root) => root.path)
      : currentWatching && currentRootPath
        ? [currentRootPath]
        : []
    if (rootPaths.length === 0) {
      return
    }
    // Cross-worktree roots are always local (see getFileSearchRoots).
    const runtimeEnvironmentId = crossWatching ? null : currentRuntimeEnvironmentId
    const handleChange = (event: WindowEventMap[typeof ORCA_WORKTREE_FILE_CHANGE_EVENT]): void => {
      const { payload } = event.detail
      if (
        (event.detail.runtimeEnvironmentId ?? null) !== runtimeEnvironmentId ||
        !rootPaths.some((rootPath) => shouldRefreshGitStatusForFileChange(payload, rootPath))
      ) {
        return
      }
      if (crossWatching) {
        noteCrossWorktreeFileChange()
      } else if (currentPendingRef.current) {
        changedDuringSearchRef.current = true
      } else {
        setStaleCurrentResults(currentResultsRef.current)
      }
    }
    window.addEventListener(ORCA_WORKTREE_FILE_CHANGE_EVENT, handleChange)
    return () => window.removeEventListener(ORCA_WORKTREE_FILE_CHANGE_EVENT, handleChange)
  }, [crossWatching, currentRootPath, currentRuntimeEnvironmentId, currentWatching, watchedRoots])

  return {
    stale: isCrossWorktree
      ? session.results !== null && session.staleResults === session.results
      : currentResults !== null && staleCurrentResults === currentResults,
    untrackedRootCount: isCrossWorktree && session.results ? roots.length - watchedRoots.length : 0
  }
}
