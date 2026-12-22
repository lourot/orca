import { useAppStore } from '@/store'
import {
  BROWSER_VISUAL_ZOOM_CHANGED_EVENT,
  BROWSER_VISUAL_ZOOM_CONFIG_CHANNEL,
  BROWSER_VISUAL_ZOOM_VIEWPORT_CHANNEL,
  BROWSER_VISUAL_ZOOM_WHEEL_CHANNEL,
  isBrowserVisualZoomViewport,
  type BrowserVisualZoomViewport
} from '../../../../../shared/browser-visual-zoom'

const resetters = new WeakMap<Electron.WebviewTag, () => void>()

/** Clear transient magnification without replacing the guest or changing site zoom. */
export function resetBrowserVisualZoom(webview: Electron.WebviewTag | null): void {
  if (webview) {
    resetters.get(webview)?.()
  }
}

/** Native pinch scales the embedder; magnify the persistent surface without destroying its guest. */
export function installBrowserVisualZoomSurface(
  webview: Electron.WebviewTag,
  content: HTMLDivElement
): void {
  if (resetters.has(webview)) {
    return
  }
  const originalOverflow = content.style.overflow
  let enabled = useAppStore.getState().settings?.experimentalBrowserVisualZoom === true
  let ready = false
  let generation = 0
  let viewport: BrowserVisualZoomViewport | null = null
  let frame: number | null = null
  const apply = (): void => {
    frame = null
    const scale = enabled ? (viewport?.scale ?? 1) : 1
    content.style.overflow = scale > 1 ? 'hidden' : originalOverflow
    if (scale === 1 || !viewport) {
      webview.style.transform = ''
      webview.style.transformOrigin = ''
      webview.style.clipPath = ''
    } else {
      const width = webview.offsetWidth
      const height = webview.offsetHeight
      const left = (-viewport.x * width) / viewport.width
      const top = (-viewport.y * height) / viewport.height
      webview.style.transformOrigin = '0 0'
      webview.style.transform = `translate(${-left}px, ${-top}px) scale(${scale})`
      webview.style.clipPath = `inset(${top / scale}px ${Math.max(0, width - (left + width) / scale)}px ${Math.max(0, height - (top + height) / scale)}px ${left / scale}px)`
    }
    content.dispatchEvent(new Event(BROWSER_VISUAL_ZOOM_CHANGED_EVENT, { bubbles: true }))
  }
  const schedule = (): void => {
    frame ??= requestAnimationFrame(apply)
  }
  const sendToGuest = (channel: string, payload: unknown): boolean => {
    try {
      webview.send(channel, payload)
      return true
    } catch (error) {
      console.warn('[browser-visual-zoom] Could not configure the browser guest', error)
      return false
    }
  }
  const configure = (reset = false): void => {
    if (ready) {
      sendToGuest(BROWSER_VISUAL_ZOOM_CONFIG_CHANNEL, { enabled, reset, generation: ++generation })
    }
  }
  const reset = (): void => {
    if (!enabled) {
      return
    }
    viewport = null
    if (frame !== null) {
      cancelAnimationFrame(frame)
    }
    apply()
    configure(true)
  }
  resetters.set(webview, reset)
  const onDomReady = (): void => {
    ready = true
    viewport = null
    if (enabled) {
      configure(true)
      schedule()
    }
  }
  const onViewport = (event: Electron.IpcMessageEvent): void => {
    if (!enabled || event.channel !== BROWSER_VISUAL_ZOOM_VIEWPORT_CHANNEL) {
      return
    }
    const value: unknown = event.args[0]
    if (
      value &&
      typeof value === 'object' &&
      'generation' in value &&
      value.generation === generation &&
      'viewport' in value &&
      isBrowserVisualZoomViewport(value.viewport)
    ) {
      viewport = value.viewport
      schedule()
    }
  }
  const onHostWheel = (event: Event): void => {
    if (
      !(event instanceof WheelEvent) ||
      event.target !== webview ||
      !enabled ||
      !ready ||
      !viewport ||
      !event.isTrusted ||
      event.defaultPrevented ||
      !event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return
    }
    const rect = webview.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) {
      return
    }
    // Chromium delivers trackpad pinch wheels to the embedder's webview element.
    const sent = sendToGuest(BROWSER_VISUAL_ZOOM_WHEEL_CHANNEL, {
      generation,
      wheel: {
        x: ((event.clientX - rect.left) * viewport.width) / rect.width,
        y: ((event.clientY - rect.top) * viewport.height) / rect.height,
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        ctrlKey: true
      }
    })
    if (sent) {
      event.preventDefault()
      event.stopPropagation()
    }
  }
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          if (enabled && viewport) {
            schedule()
          }
        })
  observer?.observe(content)
  const unsubscribe = useAppStore.subscribe((state) => {
    const next = state.settings?.experimentalBrowserVisualZoom === true
    if (enabled !== next) {
      enabled = next
      viewport = null
      configure(true)
      schedule()
    }
  })
  const dispose = (): void => {
    unsubscribe()
    observer?.disconnect()
    resetters.delete(webview)
    if (frame !== null) {
      cancelAnimationFrame(frame)
    }
    webview.removeEventListener('dom-ready', onDomReady)
    webview.removeEventListener('ipc-message', onViewport)
    webview.removeEventListener('destroyed', dispose)
    content.removeEventListener('wheel', onHostWheel)
  }
  webview.addEventListener('dom-ready', onDomReady)
  webview.addEventListener('ipc-message', onViewport)
  webview.addEventListener('destroyed', dispose)
  content.addEventListener('wheel', onHostWheel, { passive: false })
  try {
    if (webview.getWebContentsId() > 0) {
      onDomReady()
    }
  } catch {
    // Newly created tags configure on dom-ready; retained client-hosted guests are already attached.
  }
}

/** Installs the visual-zoom surface on the webview's container when it is a div; returns the webview. */
export function withBrowserVisualZoomSurface(webview: Electron.WebviewTag): Electron.WebviewTag {
  if (webview.parentElement instanceof HTMLDivElement) {
    installBrowserVisualZoomSurface(webview, webview.parentElement)
  }
  return webview
}
