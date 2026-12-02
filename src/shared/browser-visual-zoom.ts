export const BROWSER_VISUAL_ZOOM_CONFIG_CHANNEL = 'browser:visualZoomConfig'
export const BROWSER_VISUAL_ZOOM_VIEWPORT_CHANNEL = 'browser:visualZoomViewport'
export const BROWSER_VISUAL_ZOOM_WHEEL_CHANNEL = 'browser:visualZoomWheel'
export const BROWSER_VISUAL_ZOOM_CHANGED_EVENT = 'browser-visual-zoom-changed'

export type BrowserVisualZoomViewport = {
  scale: number
  x: number
  y: number
  width: number
  height: number
}

export type BrowserVisualZoomWheel = {
  x: number
  y: number
  deltaX: number
  deltaY: number
  deltaMode: number
  ctrlKey: boolean
}

/** Host-delivered pinch input uses the same bounded guest coordinate system. */
export function isBrowserVisualZoomWheel(value: unknown): value is BrowserVisualZoomWheel {
  if (
    !value ||
    typeof value !== 'object' ||
    !('x' in value) ||
    !('y' in value) ||
    !('deltaX' in value) ||
    !('deltaY' in value) ||
    !('deltaMode' in value) ||
    !('ctrlKey' in value)
  ) {
    return false
  }
  return (
    [value.x, value.y, value.deltaX, value.deltaY].every(
      (number) =>
        typeof number === 'number' && Number.isFinite(number) && Math.abs(number) <= 100_000
    ) &&
    (value.deltaMode === 0 || value.deltaMode === 1 || value.deltaMode === 2) &&
    typeof value.ctrlKey === 'boolean'
  )
}

/** Admit only bounded viewport geometry from the browser guest. */
export function isBrowserVisualZoomViewport(value: unknown): value is BrowserVisualZoomViewport {
  if (
    !value ||
    typeof value !== 'object' ||
    !('scale' in value) ||
    !('x' in value) ||
    !('y' in value) ||
    !('width' in value) ||
    !('height' in value)
  ) {
    return false
  }
  const { scale, x, y, width, height } = value
  return (
    typeof scale === 'number' &&
    Number.isFinite(scale) &&
    scale >= 1 &&
    scale <= 3 &&
    typeof width === 'number' &&
    Number.isFinite(width) &&
    width > 0 &&
    width <= 100_000 &&
    typeof height === 'number' &&
    Number.isFinite(height) &&
    height > 0 &&
    height <= 100_000 &&
    typeof x === 'number' &&
    Number.isFinite(x) &&
    x <= 0.001 &&
    x >= -width * (scale - 1) - 0.001 &&
    typeof y === 'number' &&
    Number.isFinite(y) &&
    y <= 0.001 &&
    y >= -height * (scale - 1) - 0.001
  )
}
