import type { BrowserWorkspace } from '../../../../../shared/browser/workspaces/browser-workspace-types'
import type { DetachedBrowserNoteGroup } from '../../../../../shared/browser-detached-annotation-schema'
import type { BrowserResolvedAnnotationAnchor } from '../../../../../shared/browser-annotation-anchor-resolution'

/** Browser slice members for re-anchored notes and the unsent notes of closed pages. */
export type BrowserNoteAnchorsAndDetachedNotes = {
  /**
   * Notes re-found by selector in the page's current document, by note id. Present (even empty)
   * once resolution ran for that document; never persisted.
   */
  browserAnnotationAnchorsByPageId: Record<string, Record<string, BrowserResolvedAnnotationAnchor>>
  setBrowserAnnotationAnchors: (
    pageId: string,
    anchors: readonly BrowserResolvedAnnotationAnchor[]
  ) => void
  /** Unsent notes of closed pages; only deleting the worktree or an explicit discard drops them. */
  detachedBrowserAnnotationsByWorktree: Record<string, DetachedBrowserNoteGroup[]>
  /** Moves a detached group onto a live page, up to the page's cap; the rest stays detached. */
  reattachDetachedBrowserNotes: (worktreeId: string, groupId: string, pageId: string) => void
  discardDetachedBrowserNotes: (worktreeId: string, groupId: string) => void
  /** Opens a tab on the group's origin and moves the notes onto it. */
  reopenDetachedBrowserNotes: (worktreeId: string, groupId: string) => BrowserWorkspace | null
}
