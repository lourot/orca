import type { BrowserPage } from '../../../../../../shared/browser/workspaces/browser-workspace-types'
import type { BrowserPageAnnotation } from '../../../../../../shared/browser/element-grab/browser-grab-types'
import { rehomeBrowserPageAnnotations } from '../annotations/browser-page-annotation'
import { attachDetachedNoteGroups } from '../annotations/browser-detached-annotations'
import { omitRecordKeys } from '../../worktrees/teardown/record-key-omission'
import type { BrowserSlice, BrowserSliceGet, BrowserSliceSet } from '../browser-slice-contract'
import { findPage } from './browser-page-records'

/**
 * Moves the old page's unsent notes onto its replacement. Why: the conversion replaces the page in
 * place, so its notes follow it; badges re-pin on load.
 */
export function moveConvertedPageAnnotations(
  annotationsByPageId: Record<string, BrowserPageAnnotation[]>,
  oldPageId: string,
  newPageId: string
): void {
  const carried = annotationsByPageId[oldPageId]
  delete annotationsByPageId[oldPageId]
  if (carried?.length) {
    annotationsByPageId[newPageId] = rehomeBrowserPageAnnotations(carried, newPageId)
  }
}

/** The anchors map without a replaced page's entry. */
export function withoutPageAnchors(
  state: Pick<BrowserSlice, 'browserAnnotationAnchorsByPageId'>,
  pageId: string
): Pick<BrowserSlice, 'browserAnnotationAnchorsByPageId'> {
  return {
    browserAnnotationAnchorsByPageId: omitRecordKeys(state.browserAnnotationAnchorsByPageId, [
      pageId
    ])
  }
}

/** Moves a reopened page's detached notes onto it; only onto a page that exists, else they stay detached. */
export function reattachReopenedPageNotes(
  set: BrowserSliceSet,
  get: BrowserSliceGet,
  closedPage: BrowserPage,
  reopened: { id: string } | null
): void {
  if (!reopened || !findPage(get().browserPagesByWorkspace, reopened.id)) {
    return
  }
  set(
    (s) =>
      attachDetachedNoteGroups(s, closedPage.worktreeId, (group) =>
        group.origin.pageId === closedPage.id ? reopened.id : null
      ) ?? s
  )
}
