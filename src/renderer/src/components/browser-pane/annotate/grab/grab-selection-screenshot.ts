import type { BrowserCaptureSelectionScreenshotResult } from '../../../../../../shared/browser/element-grab/browser-grab-types'
import { withTimeout } from '../../../../../../shared/concurrency/promise-timeout-fallback'
import type { BrowserGuestToolsTransport } from '../browser-guest-tools-transport'

// Main bounds its own capture; this covers a lost reply so the note card still opens without a screenshot.
const SELECTION_SCREENSHOT_TIMEOUT_MS = 4_000
const NO_SCREENSHOT: BrowserCaptureSelectionScreenshotResult = { ok: false, reason: 'timeout' }

/** The selection screenshot, or a timeout result: a hung capture must not keep the note card from opening. */
export function captureSelectionScreenshotBounded(
  transport: BrowserGuestToolsTransport,
  args: Parameters<BrowserGuestToolsTransport['captureSelectionScreenshot']>[0]
): Promise<BrowserCaptureSelectionScreenshotResult> {
  return withTimeout(
    transport.captureSelectionScreenshot(args),
    SELECTION_SCREENSHOT_TIMEOUT_MS,
    NO_SCREENSHOT
  )
}
