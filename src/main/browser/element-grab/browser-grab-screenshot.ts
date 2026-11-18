import type { BrowserGrabRect, BrowserGrabScreenshot } from '../../../shared/browser-grab-types'
import { GRAB_BUDGET } from '../../../shared/browser-grab-types'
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

const RESTORE_BROWSER_GRAB_OVERLAY_SCRIPT = `(function(){
  var g = window.__orcaGrab;
  if (g && g.host) g.host.style.display = '';
  document.querySelectorAll('[data-orca-browser-annotation-overlay]').forEach(function(el) {
    el.style.display = el.getAttribute('data-orca-previous-display') || '';
    el.removeAttribute('data-orca-previous-display');
  });
})()`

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
}
