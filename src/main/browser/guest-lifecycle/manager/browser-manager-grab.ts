import { webContents } from 'electron'
import { buildGuestOverlayScript } from '../../element-grab/grab-guest-script'
import { clampGrabPayload, clampGrabSelectedText } from '../../element-grab/browser-grab-payload'
import { captureSelectionScreenshot as captureGrabSelectionScreenshot } from '../../element-grab/browser-grab-screenshot'
import { getWorkspaceDocPageGuest } from '../../document-preview/doc-preview-guest-policy'
import type {
  BrowserGrabCancelReason,
  BrowserGrabResult,
  BrowserGrabRect,
  BrowserGrabPayload,
  BrowserGrabScreenshot
} from '../../../../shared/browser-grab-types'
import { BrowserManagerViewport } from './browser-manager-viewport'
import {
  buildResolveBrowserAnnotationAnchorsScript,
  parseResolvedBrowserAnnotationAnchors,
  type BrowserAnnotationAnchorRequest,
  type BrowserResolvedAnnotationAnchor
} from '../../../../shared/browser-annotation-anchor-resolution'
import { BROWSER_ANNOTATION_VIEWPORT_BRIDGE_WORLD_ID } from '../../../../shared/browser-annotation-viewport-bridge'
import { GRAB_MODE_SCRIPT_TIMEOUT_MS, settleGrabAwait } from '../../browser-grab-await-timeout'

// Electron's executeJavaScript waits for did-stop-loading, so a guest destroyed mid-load never settles it.
function runOverlayScript(guest: Electron.WebContents, mode: 'arm' | 'teardown'): Promise<boolean> {
  const ran = new Promise<boolean>((resolve) => {
    const settle = (result: boolean): void => {
      guest.off('destroyed', onDestroyed)
      resolve(result)
    }
    const onDestroyed = (): void => settle(false)
    guest.once('destroyed', onDestroyed)
    guest.executeJavaScript(buildGuestOverlayScript(mode)).then(
      () => settle(true),
      () => settle(false)
    )
  })
  // A live guest whose load never stops would otherwise block every later grab request for the page.
  return settleGrabAwait(ran, false, 'set-grab-mode', GRAB_MODE_SCRIPT_TIMEOUT_MS)
}

export abstract class BrowserManagerGrab extends BrowserManagerViewport {
  /** Throttle leases held while a page's picker is armed, so hover and capture keep painting. */
  private readonly grabActiveReleaseByPageId = new Map<string, () => void>()

  /** Ends the page's armed-picker lease; idle guests return to upstream's background throttling. */
  releaseGrabGuestActive(browserTabId: string): void {
    const release = this.grabActiveReleaseByPageId.get(browserTabId)
    this.grabActiveReleaseByPageId.delete(browserTabId)
    release?.()
  }

  private holdGrabGuestActive(browserTabId: string, guest: Electron.WebContents): void {
    // Acquire before releasing the previous lease so a re-arm never drops the count to zero, which
    // would re-throttle and replay a hide on the visible guest mid-annotation.
    const previous = this.grabActiveReleaseByPageId.get(browserTabId)
    this.grabActiveReleaseByPageId.set(browserTabId, this.holdGuestActive(guest.id))
    previous?.()
  }

  /** Authorize tools for browsing and document guests; documents stay outside browsing maps. */
  getAuthorizedGuest(
    browserTabId: string,
    senderWebContentsId: number
  ): Electron.WebContents | null {
    const docGuest = getWorkspaceDocPageGuest(browserTabId, senderWebContentsId)
    if (docGuest) {
      return docGuest
    }
    const registeredRenderer = this.rendererWebContentsIdByTabId.get(browserTabId)
    if (registeredRenderer == null || registeredRenderer !== senderWebContentsId) {
      return null
    }
    const guestId = this.webContentsIdByTabId.get(browserTabId)
    if (guestId == null) {
      return null
    }
    const guest = webContents.fromId(guestId)
    if (!guest || guest.isDestroyed()) {
      // Clear every per-tab entry when a guest is stale.
      this.unregisterGuest(browserTabId)
      return null
    }
    return guest
  }

  hasActiveGrabOp(browserTabId: string): boolean {
    return this.grabSessionController.hasActiveGrabOp(browserTabId)
  }

  async setGrabMode(
    browserTabId: string,
    enabled: boolean,
    guest: Electron.WebContents
  ): Promise<boolean> {
    if (!enabled) {
      const hadActiveGrabOp = this.hasActiveGrabOp(browserTabId)
      this.cancelGrabOp(browserTabId, 'user')
      this.releaseGrabGuestActive(browserTabId)
      if (hadActiveGrabOp) {
        return true
      }
      return runOverlayScript(guest, 'teardown')
    }
    // Keep the guest unthrottled while armed so hover frames and the pick screenshot keep running.
    this.holdGrabGuestActive(browserTabId, guest)
    // Arm eagerly so hover feedback appears before selection starts.
    const armed = await runOverlayScript(guest, 'arm')
    if (!armed) {
      this.releaseGrabGuestActive(browserTabId)
    }
    return armed
  }

  async awaitGrabSelection(
    browserTabId: string,
    opId: string,
    guest: Electron.WebContents
  ): Promise<BrowserGrabResult> {
    const result = await this.grabSessionController.awaitGrabSelection(browserTabId, opId, guest)
    // 'user' also marks a replaced op, whose page is being re-armed and still needs the lease.
    if (result.kind === 'error' || (result.kind === 'cancelled' && result.reason !== 'user')) {
      this.releaseGrabGuestActive(browserTabId)
    }
    return result
  }

  cancelGrabOp(browserTabId: string, reason: BrowserGrabCancelReason): void {
    this.grabSessionController.cancelGrabOp(browserTabId, reason)
  }

  async captureSelectionScreenshot(
    _browserTabId: string,
    rect: BrowserGrabRect,
    guest: Electron.WebContents
  ): Promise<BrowserGrabScreenshot | null> {
    const releasePaint = this.holdPaintForCapture(guest.id)
    try {
      return await captureGrabSelectionScreenshot(rect, guest)
    } finally {
      releasePaint()
    }
  }

  /** Re-finds saved notes' elements after a reload; runs isolated so page scripts cannot spoof it. */
  async resolveAnnotationAnchors(
    anchors: readonly BrowserAnnotationAnchorRequest[],
    guest: Electron.WebContents
  ): Promise<BrowserResolvedAnnotationAnchor[]> {
    if (anchors.length === 0) {
      return []
    }
    try {
      const raw: unknown = await guest.executeJavaScriptInIsolatedWorld(
        BROWSER_ANNOTATION_VIEWPORT_BRIDGE_WORLD_ID,
        [{ code: buildResolveBrowserAnnotationAnchorsScript(anchors) }],
        false
      )
      return parseResolvedBrowserAnnotationAnchors(raw, anchors)
    } catch {
      return []
    }
  }

  /** Text selected inside the picked element since the pick; null when none or no pick is open. */
  async readGrabSelectedText(guest: Electron.WebContents): Promise<string | null> {
    try {
      return clampGrabSelectedText(
        await guest.executeJavaScript(buildGuestOverlayScript('readSelectedText'))
      )
    } catch {
      return null
    }
  }

  /** Preserve the active selection overlay and awaitClick listener. */
  async extractHoverPayload(
    _browserTabId: string,
    guest: Electron.WebContents
  ): Promise<BrowserGrabPayload | null> {
    try {
      const rawPayload = await guest.executeJavaScript(buildGuestOverlayScript('extractHover'))
      if (!rawPayload || typeof rawPayload !== 'object') {
        return null
      }
      return clampGrabPayload(rawPayload)
    } catch {
      return null
    }
  }
}
