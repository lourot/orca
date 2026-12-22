import { useCallback, useMemo, useRef, useState } from 'react'
import type { BrowserGrabPayload } from '../../../../../shared/browser/element-grab/browser-grab-types'
import { restoredBrowserAnnotationPayload } from '@/store/slices/browser/annotations/browser-annotation-drafts'
import { withSelectionAtAdd } from './read-pending-annotation-selected-text'

/**
 * The pending annotation draft. One left open when the pane last unmounted (its worktree went
 * inactive) comes back unanchored: the page may have scrolled or reloaded since, so its note is
 * re-found by selector.
 */
export function usePendingAnnotationDraft(browserTabId: string) {
  const [pendingAnnotationPayload, setPendingAnnotationPayload] =
    useState<BrowserGrabPayload | null>(() => restoredBrowserAnnotationPayload(browserTabId))
  const pendingAnnotationPayloadRef = useRef<BrowserGrabPayload | null>(pendingAnnotationPayload)
  // The draft whose element went away with its document; compared by identity so a new pick re-anchors.
  const [unanchoredPayload, setUnanchoredPayload] = useState<BrowserGrabPayload | null>(
    pendingAnnotationPayload
  )
  const unanchoredPayloadRef = useRef<BrowserGrabPayload | null>(unanchoredPayload)
  const unanchored =
    pendingAnnotationPayload !== null && pendingAnnotationPayload === unanchoredPayload

  /** Keeps the draft (and its typed comment) when its document goes away; the card then floats unanchored. */
  const detach = useCallback((cancel: () => void): void => {
    const pending = pendingAnnotationPayloadRef.current
    cancel()
    if (pending) {
      pendingAnnotationPayloadRef.current = pending
      unanchoredPayloadRef.current = pending
      setPendingAnnotationPayload(pending)
      setUnanchoredPayload(pending)
    }
  }, [])

  /**
   * The payload to save for an Add, and whether its geometry is from the current document. Only a
   * live pick can read a selection made after the click; null when a cancel or a second Add
   * settled this draft during that read.
   */
  const resolveAdd = useCallback(
    async (
      payload: BrowserGrabPayload,
      toolTargetId: string
    ): Promise<{ latest: BrowserGrabPayload; measured: boolean } | null> => {
      const measured = payload !== unanchoredPayloadRef.current
      const latest = measured ? await withSelectionAtAdd(toolTargetId, payload) : payload
      return pendingAnnotationPayloadRef.current === payload ? { latest, measured } : null
    },
    []
  )

  return useMemo(
    () => ({
      pendingAnnotationPayload,
      setPendingAnnotationPayload,
      pendingAnnotationPayloadRef,
      unanchored,
      detach,
      resolveAdd
    }),
    [pendingAnnotationPayload, unanchored, detach, resolveAdd]
  )
}
