import type { BrowserPage } from '../../../../../../shared/browser/workspaces/browser-workspace-types'
import type { BrowserSlice } from '../browser-slice-contract'
import { omitRecordKeys } from '../../worktrees/teardown/record-key-omission'
import {
  detachedNoteGroupsForClosedPages,
  withDetachedNoteGroups
} from './browser-detached-annotations'

export { deleteBrowserAnnotationDrafts } from './browser-annotation-drafts'

type ClosedPageNoteState = Pick<
  BrowserSlice,
  | 'browserAnnotationsByPageId'
  | 'browserAnnotationMarkerIdsByPageId'
  | 'browserAnnotationAnchorsByPageId'
  | 'detachedBrowserAnnotationsByWorktree'
>

/**
 * Note state after a tab's pages close: their live notes, markers and anchors go, and their unsent
 * notes move to the worktree's detached groups. Why: unsent notes outlive their tab (close, sleep,
 * window.close()); reopening puts them back.
 */
export function closedPageNoteState(
  s: ClosedPageNoteState,
  closedPages: readonly BrowserPage[],
  owningWorktreeId: string
): ClosedPageNoteState {
  const closedPageIds = closedPages.map((page) => page.id)
  return {
    browserAnnotationsByPageId: omitRecordKeys(s.browserAnnotationsByPageId, closedPageIds),
    browserAnnotationMarkerIdsByPageId: omitRecordKeys(
      s.browserAnnotationMarkerIdsByPageId,
      closedPageIds
    ),
    browserAnnotationAnchorsByPageId: omitRecordKeys(
      s.browserAnnotationAnchorsByPageId,
      closedPageIds
    ),
    detachedBrowserAnnotationsByWorktree: withDetachedNoteGroups(
      s.detachedBrowserAnnotationsByWorktree,
      owningWorktreeId,
      detachedNoteGroupsForClosedPages(closedPages, s.browserAnnotationsByPageId)
    )
  }
}
