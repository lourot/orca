import { useEffect } from 'react'
import { BROWSER_VISUAL_ZOOM_CHANGED_EVENT } from '../../../../../shared/browser-visual-zoom'
import {
  getBrowserPageViewportScrollState,
  type BrowserPageViewportScrollState
} from './browser-page-viewport'

export function useBrowserPageViewportScrollReporting(
  browserPageId: string,
  scroller: HTMLDivElement | null,
  viewportPresetId: string | null
): void {
  useEffect(() => {
    let reportFrame: number | null = null
    const send = (): void => {
      reportFrame = null
      const state: BrowserPageViewportScrollState | null =
        getBrowserPageViewportScrollState(browserPageId)
      if (state) {
        window.api.browser.reportViewportScrollState?.({ browserPageId, state })
      }
    }
    const report = (): void => {
      if (typeof requestAnimationFrame === 'undefined') {
        send()
        return
      }
      if (reportFrame === null) {
        reportFrame = requestAnimationFrame(send)
      }
    }
    report()
    if (!scroller) {
      return () => {
        if (reportFrame !== null && typeof cancelAnimationFrame !== 'undefined') {
          cancelAnimationFrame(reportFrame)
        }
      }
    }
    scroller.addEventListener('scroll', report, { passive: true })
    scroller.addEventListener(BROWSER_VISUAL_ZOOM_CHANGED_EVENT, report)
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(report)
    resizeObserver?.observe(scroller)
    // A new box size changes the scroll range without resizing the scroller.
    if (scroller.firstElementChild) {
      resizeObserver?.observe(scroller.firstElementChild)
    }
    return () => {
      scroller.removeEventListener('scroll', report)
      scroller.removeEventListener(BROWSER_VISUAL_ZOOM_CHANGED_EVENT, report)
      resizeObserver?.disconnect()
      if (reportFrame !== null && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(reportFrame)
      }
    }
  }, [browserPageId, scroller, viewportPresetId])
}
