import { useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import type { CrossWorktreeSearchResult, FileSearchScope } from './cross-worktree-search-roots'
import type { InitialSearchDraft } from './use-search-draft-lifecycle'

export type CrossWorktreeSearchSession = {
  scope: FileSearchScope
  /** Field text while a cross-worktree scope is active, so the field remounted for another worktree shows it. */
  draft: string
  /** Text the user asked to search; results show only while the field still holds it. */
  searchedQuery: string | null
  results: CrossWorktreeSearchResult | null
  /** A known limit (input too long), shown muted instead of as a miss. */
  notice: string | null
  loading: boolean
  /** Advances per settled search, so an equal outcome is announced again. */
  generation: number
  collapsedFiles: ReadonlySet<string>
  /** The results identity that may no longer match disk. */
  staleResults: CrossWorktreeSearchResult | null
}

const INITIAL_SESSION: CrossWorktreeSearchSession = {
  scope: 'current',
  draft: '',
  searchedQuery: null,
  results: null,
  notice: null,
  loading: false,
  generation: 0,
  collapsedFiles: new Set(),
  staleResults: null
}

// Why module state, not the field: the field remounts per worktree, and opening a result switches worktree.
let session = INITIAL_SESSION
let changedDuringSearch = false
let viewerCount = 0
let releaseTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

export function getCrossWorktreeSearchSession(): CrossWorktreeSearchSession {
  return session
}

export function updateCrossWorktreeSearchSession(
  updates: Partial<CrossWorktreeSearchSession>
): void {
  session = { ...session, ...updates }
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useCrossWorktreeSearchSession(): CrossWorktreeSearchSession {
  return useSyncExternalStore(subscribe, getCrossWorktreeSearchSession)
}

export function beginCrossWorktreeSearch(query: string): void {
  changedDuringSearch = false
  updateCrossWorktreeSearchSession({
    searchedQuery: query,
    results: null,
    notice: null,
    loading: true,
    staleResults: null
  })
}

/** Commits a settled search; a change seen while it ran, or nobody watching, leaves it outdated. */
export function commitCrossWorktreeSearch(
  results: CrossWorktreeSearchResult | null,
  notice: string | null = null
): void {
  const outdated = results !== null && (changedDuringSearch || viewerCount === 0)
  changedDuringSearch = false
  updateCrossWorktreeSearchSession({
    results,
    notice,
    loading: false,
    generation: session.generation + 1,
    staleResults: outdated ? results : null
  })
}

/** A watched root changed on disk. */
export function noteCrossWorktreeFileChange(): void {
  if (session.loading) {
    changedDuringSearch = true
  } else if (session.results && session.staleResults !== session.results) {
    updateCrossWorktreeSearchSession({ staleResults: session.results })
  }
}

export function toggleCrossWorktreeCollapsedFile(filePath: string): void {
  const collapsedFiles = new Set(session.collapsedFiles)
  if (!collapsedFiles.delete(filePath)) {
    collapsedFiles.add(filePath)
  }
  updateCrossWorktreeSearchSession({ collapsedFiles })
}

/**
 * Holds the cross-worktree watch while results are on screen. The last release stops watching and
 * marks the kept results outdated, since changes made while nobody watches are never seen.
 */
export function retainCrossWorktreeSearchView(): () => void {
  viewerCount += 1
  if (releaseTimer !== null) {
    clearTimeout(releaseTimer)
    releaseTimer = null
  }
  let released = false
  return () => {
    if (released) {
      return
    }
    released = true
    viewerCount -= 1
    if (viewerCount > 0) {
      return
    }
    // Why deferred: opening a result remounts the field for its worktree in the same commit; that is not leaving.
    releaseTimer = setTimeout(() => {
      releaseTimer = null
      if (viewerCount > 0) {
        return
      }
      useAppStore.getState().setFileSearchWatchWorktreeIds([])
      if (session.results && session.staleResults !== session.results) {
        updateCrossWorktreeSearchSession({ staleResults: session.results })
      }
    }, 0)
  }
}

/** A field mounting under a cross-worktree scope shows the shared draft; a pending seed still wins. */
export function withCrossWorktreeDraft(initial: InitialSearchDraft): InitialSearchDraft {
  if (session.scope === 'current' || initial.seeded) {
    return initial
  }
  return { text: session.draft, allowShort: false, textLatch: false, seeded: false }
}
