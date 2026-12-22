import type React from 'react'
import { useAppStore } from '@/store'
import type { BrowserPageAnnotation } from '../../../../../shared/browser/element-grab/browser-grab-types'
import { DetachedBrowserNotesButton, useDetachedBrowserNoteCount } from './detached-browser-notes'
import { browserAnnotationMatchesPageUrl } from './viewport/browser-annotation-page-url'

/** Notes kept from closed pages (to add to this one) and this page's notes no longer found on it. */
export function useClosedAndMissingPageNotes(
  worktreeId: string,
  pageId: string,
  currentUrl: string | undefined
): {
  detachedNotes: React.JSX.Element | null
  isNotFound: (annotation: BrowserPageAnnotation) => boolean
} {
  const detachedNoteCount = useDetachedBrowserNoteCount(worktreeId)
  // Optional reads: pane suites mock partial stores without these maps.
  const anchors = useAppStore((s) => s.browserAnnotationAnchorsByPageId?.[pageId])
  const markerIds = useAppStore((s) => s.browserAnnotationMarkerIdsByPageId?.[pageId])
  const detachedNotes =
    detachedNoteCount > 0 ? (
      <DetachedBrowserNotesButton
        worktreeId={worktreeId}
        count={detachedNoteCount}
        attachToPageId={pageId}
        showLabel
      />
    ) : null
  const isNotFound = (annotation: BrowserPageAnnotation): boolean =>
    // Only once resolution ran for this document, and only for notes taken on it.
    anchors !== undefined &&
    !anchors[annotation.id] &&
    !markerIds?.includes(annotation.id) &&
    (currentUrl === undefined ||
      browserAnnotationMatchesPageUrl(annotation.payload.page.sanitizedUrl, currentUrl))
  return { detachedNotes, isNotFound }
}
