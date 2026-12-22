import type { IpcRenderer } from 'electron'
import {
  BROWSER_VISUAL_ZOOM_CONFIG_CHANNEL,
  BROWSER_VISUAL_ZOOM_VIEWPORT_CHANNEL,
  BROWSER_VISUAL_ZOOM_WHEEL_CHANNEL,
  isBrowserVisualZoomWheel,
  type BrowserVisualZoomWheel
} from '../shared/browser-visual-zoom'
import {
  containPanZoomView,
  getFittedPanZoomView,
  getPanZoomViewOffset,
  panView,
  zoomViewAt
} from '../shared/document-preview/pan-zoom-view'

/** Keep visual magnification outside the page's main world and its saved page zoom. */
export function installBrowserVisualZoom(
  ipcRenderer: Pick<IpcRenderer, 'on' | 'sendToHost'>
): void {
  let enabled = false
  let generation = 0
  const size = (): { width: number; height: number } => ({ width: innerWidth, height: innerHeight })
  let view = getFittedPanZoomView(size())
  const report = (): void => {
    const viewport = size()
    const offset = getPanZoomViewOffset(view, viewport, view.zoom)
    ipcRenderer.sendToHost(BROWSER_VISUAL_ZOOM_VIEWPORT_CHANNEL, {
      generation,
      viewport: {
        scale: view.zoom,
        ...offset,
        ...viewport
      }
    })
  }
  ipcRenderer.on(BROWSER_VISUAL_ZOOM_CONFIG_CHANNEL, (_event, config: unknown) => {
    if (
      !config ||
      typeof config !== 'object' ||
      !('enabled' in config) ||
      typeof config.enabled !== 'boolean' ||
      !('generation' in config) ||
      typeof config.generation !== 'number' ||
      !Number.isSafeInteger(config.generation)
    ) {
      return
    }
    enabled = config.enabled
    generation = config.generation
    if (!enabled || ('reset' in config && config.reset === true)) {
      view = getFittedPanZoomView(size())
    }
    report()
  })
  addEventListener('resize', () => {
    if (enabled) {
      const viewport = size()
      view = containPanZoomView(view, { content: viewport, viewport, fitScale: 1 })
      report()
    }
  })
  addEventListener(
    'wheel',
    (event) => {
      if (
        !enabled ||
        !event.isTrusted ||
        event.defaultPrevented ||
        event.metaKey ||
        event.altKey ||
        (!event.ctrlKey && view.zoom === 1)
      ) {
        return
      }
      if (
        consumeWheel({
          x: event.clientX,
          y: event.clientY,
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          deltaMode: event.deltaMode,
          ctrlKey: event.ctrlKey
        })
      ) {
        event.preventDefault()
      }
    },
    { passive: false }
  )
  ipcRenderer.on(BROWSER_VISUAL_ZOOM_WHEEL_CHANNEL, (_event, input: unknown) => {
    if (
      enabled &&
      input &&
      typeof input === 'object' &&
      'generation' in input &&
      input.generation === generation &&
      'wheel' in input &&
      isBrowserVisualZoomWheel(input.wheel)
    ) {
      consumeWheel(input.wheel)
    }
  })

  /** One state owner handles both guest wheels and embedder-delivered pinch wheels. */
  function consumeWheel(input: BrowserVisualZoomWheel): boolean {
    const viewport = size()
    const unit = input.deltaMode === 1 ? 16 : input.deltaMode === 2 ? viewport.height : 1
    const delta = { x: input.deltaX * unit, y: input.deltaY * unit }
    if (!Number.isFinite(delta.x) || !Number.isFinite(delta.y)) {
      return false
    }
    if (input.ctrlKey) {
      const offset = getPanZoomViewOffset(view, viewport, view.zoom)
      const nextZoom = Math.min(3, Math.max(1, view.zoom * Math.exp(-delta.y * 0.01)))
      view = zoomViewAt({
        view,
        nextZoom,
        anchor: {
          x: offset.x + input.x * view.zoom,
          y: offset.y + input.y * view.zoom
        },
        viewport,
        fitScale: 1,
        content: viewport,
        contain: true
      })
    } else {
      const next = panView(view, { x: -delta.x, y: -delta.y }, view.zoom, viewport, viewport)
      if (next.center.x === view.center.x && next.center.y === view.center.y) {
        // Let the page's own scroller take over at a magnified edge.
        return false
      }
      view = next
    }
    report()
    return true
  }
}
