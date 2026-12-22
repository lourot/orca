import { useEffect, type Dispatch, type SetStateAction } from 'react'
import type { BrowserOverlayViewport } from '../../describe-page/browser-annotation-geometry'
import { subscribeBrowserPageViewportScroll } from '../../host-guest/viewport/browser-page-viewport'
import { BROWSER_VISUAL_ZOOM_CHANGED_EVENT } from '../../../../../../shared/browser-visual-zoom'

export function useBrowserPageAnnotationViewportTracking({
  isActive,
  pendingAnnotation,
  annotationCount,
  container,
  scroller,
  setBrowserOverlayViewport
}: {
  isActive: boolean
  pendingAnnotation: unknown
  annotationCount: number
  container: HTMLDivElement | null
  scroller: HTMLDivElement | null
  setBrowserOverlayViewport: Dispatch<SetStateAction<BrowserOverlayViewport>>
}): void {
  useEffect(() => {
    if (!isActive) {
      return
    }
    let frame: number | null = null
    const bump = (): void => {
      if (frame !== null) {
        return
      }
      frame = window.requestAnimationFrame(() => {
        frame = null
        setBrowserOverlayViewport((current) => ({ ...current, version: current.version + 1 }))
      })
    }
    const trackAnnotations = pendingAnnotation || annotationCount > 0
    const observer =
      !trackAnnotations || typeof ResizeObserver === 'undefined' || !container
        ? null
        : new ResizeObserver(bump)
    if (observer && container) {
      observer.observe(container)
    }
    const unsubscribe = trackAnnotations
      ? subscribeBrowserPageViewportScroll(scroller, bump)
      : () => {}
    container?.addEventListener(BROWSER_VISUAL_ZOOM_CHANGED_EVENT, bump)
    return () => {
      container?.removeEventListener(BROWSER_VISUAL_ZOOM_CHANGED_EVENT, bump)
      observer?.disconnect()
      unsubscribe()
      if (frame !== null) {
        window.cancelAnimationFrame(frame)
      }
    }
  }, [annotationCount, container, isActive, pendingAnnotation, scroller, setBrowserOverlayViewport])
}
