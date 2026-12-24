import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { BrowserScreencastFrameMetadata } from '../screencast/browser-screencast-protocol'
import type { BrowserTouchLayout } from './browser-touch-geometry'
import type { MobileBrowserTab } from '../../session/tabs/mobile-session-tabs'

type SelectionStream = { supported: boolean; shown: boolean }

/** What the text selection may trust about the stream: whether the host measures page text, and
 *  whether the frame it was drawn over is still on screen. Anything that moves or replaces the
 *  page drops the selection, as does a long-press timer still pending. */
export function useBrowserSelectionLifecycle(args: {
  clearLongPressTimer: () => void
  frameMetadata: BrowserScreencastFrameMetadata | null
  handlePageEvent: (payload: unknown) => boolean
  client: RpcClient | null
  worktreeId: string
  tab: Pick<MobileBrowserTab, 'browserPageId' | 'url' | 'loading'>
  layout: BrowserTouchLayout | null
  viewMode: string
  foregroundVisit: number | null
}) {
  const { clearLongPressTimer, frameMetadata, handlePageEvent } = args
  const stream = useRef<SelectionStream>({ supported: false, shown: false })
  // The selection hook installs its dismiss here.
  const dismissRef = useRef<() => void>(() => {})
  const invalidate = useCallback(() => {
    clearLongPressTimer()
    dismissRef.current()
  }, [clearLongPressTimer])

  const { client, worktreeId, layout, viewMode, foregroundVisit } = args
  const { browserPageId: pageId, url, loading } = args.tab
  // Whether a frame is on screen; a restarted stream often keeps showing the same one.
  const hasFrame = useRef(false)
  useLayoutEffect(() => {
    // A new stream must announce text support again before a selection starts.
    stream.current = { supported: false, shown: hasFrame.current }
    return invalidate
  }, [invalidate, client, worktreeId, pageId, layout, viewMode, foregroundVisit])

  // Navigation invalidates the range but the same stream won't send another ready event.
  useLayoutEffect(invalidate, [invalidate, url, loading])

  // A scrolled, resized or replaced frame no longer matches the highlight drawn over it.
  useEffect(() => {
    if (stream.current.shown) {
      invalidate()
    }
    hasFrame.current = frameMetadata !== null
    stream.current.shown = hasFrame.current
  }, [frameMetadata, invalidate])

  // Sees every stream event before the page-prompt reader, which the stream already calls first.
  const handleStreamEvent = useCallback(
    (payload: unknown): boolean => {
      const event = typeof payload === 'object' && payload !== null ? payload : null
      const type = event && 'type' in event ? event.type : undefined
      if (type === 'ready') {
        stream.current.supported =
          event !== null && 'textSelection' in event && event.textSelection === true
      } else if (type === 'end' || type === 'error') {
        stream.current.supported = false
        invalidate()
      } else if (type === 'dialog') {
        invalidate()
      }
      return handlePageEvent(payload)
    },
    [handlePageEvent, invalidate]
  )

  return { stream, dismissRef, invalidate, handleStreamEvent }
}

export type BrowserSelectionLifecycle = ReturnType<typeof useBrowserSelectionLifecycle>
