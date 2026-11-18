import { randomUUID } from 'node:crypto'
import type {
  BrowserGrabRect,
  BrowserGrabScreenshot
} from '../../../shared/browser/element-grab/browser-grab-types'
import { GRAB_BUDGET } from '../../../shared/browser/element-grab/browser-grab-types'
import { GRAB_CAPTURE_TIMEOUT_MS, settleGrabAwait } from '../browser-grab-await-timeout'

const HIDE_BROWSER_GRAB_OVERLAY_SCRIPT = `(function(){
  var g = window.__orcaGrab;
  if (g && g.host) g.host.style.display = 'none';
  document.querySelectorAll('[data-orca-browser-annotation-overlay]').forEach(function(el) {
    // An overlapping capture already hid it; saving 'none' would keep the badge hidden for good.
    if (!el.hasAttribute('data-orca-previous-display')) {
      el.setAttribute('data-orca-previous-display', el.style.display || '');
    }
    el.style.display = 'none';
  });
})()`

function sameSnapshot(a: Snapshot, b: Snapshot): boolean {
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height &&
    a.viewportWidth === b.viewportWidth
  )
}

export async function captureSelectionScreenshot(
  rect: BrowserGrabRect,
  guest: Electron.WebContents
): Promise<BrowserGrabScreenshot | null> {
  try {
    // Normalize nonfinite IPC coordinates before passing them to image.crop().
    const safeN = (n: unknown, fallback = 0): number =>
      typeof n === 'number' && Number.isFinite(n) ? n : fallback
    const safeRect = {
      x: safeN(rect.x),
      y: safeN(rect.y),
      width: safeN(rect.width),
      height: safeN(rect.height)
    }

    // Hide selection overlays during capture and attempt restoration even if capture fails.
    // Every guest call is bounded: a hung capture would keep the note card from opening.
    await settleGrabAwait(
      guest.executeJavaScript(HIDE_BROWSER_GRAB_OVERLAY_SCRIPT),
      undefined,
      'capture-overlay-script',
      GRAB_CAPTURE_TIMEOUT_MS
    )
    let image: Electron.NativeImage | null
    try {
      image = await settleGrabAwait(guest.capturePage(), null, 'capture', GRAB_CAPTURE_TIMEOUT_MS)
    } finally {
      await settleGrabAwait(
        guest.executeJavaScript(RESTORE_BROWSER_GRAB_OVERLAY_SCRIPT),
        undefined,
        'capture-overlay-script',
        GRAB_CAPTURE_TIMEOUT_MS
      )
    }
    if (!image || image.isEmpty()) {
      return null
    }

    const bitmapSize = image.getSize()
    // Derive bitmap/CSS scaling from this guest, avoiding primary-display DPI assumptions.
    const viewportCSSWidth: unknown = await settleGrabAwait(
      guest.executeJavaScript('window.innerWidth'),
      null,
      'viewport-width',
      GRAB_CAPTURE_TIMEOUT_MS
    )
    if (typeof viewportCSSWidth !== 'number' || viewportCSSWidth <= 0) {
      return null
    }
    const scaleFactor = bitmapSize.width / viewportCSSWidth

    const cropX = Math.max(0, Math.round(safeRect.x * scaleFactor))
    const cropY = Math.max(0, Math.round(safeRect.y * scaleFactor))
    const cropW = Math.min(bitmapSize.width - cropX, Math.round(safeRect.width * scaleFactor))
    const cropH = Math.min(bitmapSize.height - cropY, Math.round(safeRect.height * scaleFactor))

    if (cropW <= 0 || cropH <= 0) {
      return null
    }

    const cropped = image.crop({ x: cropX, y: cropY, width: cropW, height: cropH })
    const pngBuffer = cropped.toPNG()

    if (pngBuffer.byteLength > GRAB_BUDGET.screenshotMaxBytes) {
      return null
    }

    const dataUrl = `data:image/png;base64,${pngBuffer.toString('base64')}`
    // Report CSS dimensions to match the selection rectangles.
    return {
      mimeType: 'image/png',
      dataUrl,
      width: Math.round(cropW / scaleFactor),
      height: Math.round(cropH / scaleFactor)
    }
  } catch {
    // The guest or compositor surface may disappear during capture.
    return null
  }
  if (
    !('x' in value) ||
    !('y' in value) ||
    !('width' in value) ||
    !('height' in value) ||
    !('viewportWidth' in value)
  ) {
    return null
  }
  const { x, y, width, height, viewportWidth } = value
  const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
  return finite(x) &&
    finite(y) &&
    finite(width) &&
    finite(height) &&
    finite(viewportWidth) &&
    width > 0 &&
    height > 0 &&
    viewportWidth > 0
    ? { x, y, width, height, viewportWidth }
    : null
}

/** Covers both the wait for a native capture already in flight on the guest and this readback. */
export const SELECTION_CAPTURE_DEADLINE_MS = 2_000

export async function captureSelectionScreenshot(
  _rect: BrowserGrabRect,
  guest: Electron.WebContents,
  selectionId: string | undefined,
  holdPaint: () => () => void
): Promise<BrowserGrabScreenshot | null> {
  if (!selectionId || capturing.has(guest) || guest.isDestroyed()) {
    return null
  }
  let releasePaint: () => void
  try {
    releasePaint = holdPaint()
  } catch {
    return null
  }
  capturing.add(guest)
  const scope = grabDocumentScope(guest)
  // The picker main knows is live now. Cancel or a new arm retires it in main synchronously, before
  // any page report it races, so the native submission checks it, not only the page's answer.
  const pickerAtStart = scope.overlayId
  const pickerStillOwned = (): boolean => scope.current && scope.overlayId === pickerAtStart
  const captureId = randomUUID()
  // Once the readback is submitted the lane helper owns the lease: held until Electron settles it.
  let paintHandedOff = false
  try {
    const prepared = await requestGrabExecution(guest, '', {
      scope,
      loadedOnly: true,
      pick: { selectionId, operation: 'prepareCapture', captureId }
    })
    const rect = prepared.ok ? readSnapshot(prepared.value) : null
    if (!rect || !scope.current || guest.isDestroyed()) {
      return null
    }
    // The pick is still live, in this document, where it was when the capture was prepared.
    const pickUnchanged = async (): Promise<boolean> => {
      const checked = await requestGrabExecution(guest, '', {
        scope,
        loadedOnly: true,
        pick: { selectionId, operation: 'snapshot' }
      })
      const current = checked.ok ? readSnapshot(checked.value) : null
      return current !== null && scope.current && sameSnapshot(current, rect)
    }
    // The shared lane keeps this readback from overlapping Draw's or the paint restore's capture.
    // A readback that waited for the lane confirms the pick again first: a pick cancelled, replaced
    // or detached meanwhile must not cost a native readback another capture is waiting behind.
    paintHandedOff = true
    const image = await readbackThroughCaptureLane(
      guest,
      new AbortController().signal,
      releasePaint,
      SELECTION_CAPTURE_DEADLINE_MS,
      { canSubmit: pickerStillOwned, confirmAfterWait: pickUnchanged }
    )
    if (!image || image.isEmpty() || !pickerStillOwned() || guest.isDestroyed()) {
      return null
    }
    if (!(await pickUnchanged())) {
      return null
    }
    // Main may have retired the picker while that page answer was in transit: no bytes then.
    if (!pickerStillOwned() || guest.isDestroyed()) {
      return null
    }
    const bitmap = image.getSize()
    const scale = bitmap.width / rect.viewportWidth
    if (!Number.isFinite(scale) || scale <= 0) {
      return null
    }
    const crop = selectionCropRect(rect, scale, bitmap)
    if (!crop) {
      return null
    }
    const { x, y, width, height } = crop
    const png = image.crop({ x, y, width, height }).toPNG()
    if (png.byteLength > GRAB_BUDGET.screenshotMaxBytes) {
      return null
    }
    return {
      mimeType: 'image/png',
      dataUrl: `data:image/png;base64,${png.toString('base64')}`,
      width: Math.round(width / scale),
      height: Math.round(height / scale)
    }
  } catch {
    return null
  } finally {
    restoreGrabCapture(scope, captureId)
    // A readback the deadline abandoned keeps the guest's capture lane, not this guard.
    capturing.delete(guest)
    if (!paintHandedOff) {
      releasePaint()
    }
  }
}

/**
 * The element's box in bitmap pixels, cut to the bitmap on each side: a box partly off the top or
 * left keeps its far edge where it is instead of growing past the element.
 */
export function selectionCropRect(
  rect: { x: number; y: number; width: number; height: number },
  scale: number,
  bitmap: { width: number; height: number }
): { x: number; y: number; width: number; height: number } | null {
  const x = Math.max(0, Math.round(rect.x * scale))
  const y = Math.max(0, Math.round(rect.y * scale))
  const width = Math.min(bitmap.width, Math.round((rect.x + rect.width) * scale)) - x
  const height = Math.min(bitmap.height, Math.round((rect.y + rect.height) * scale)) - y
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
    return null
  }
  return { x, y, width, height }
}
