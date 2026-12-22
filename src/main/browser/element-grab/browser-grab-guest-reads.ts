import {
  buildResolveBrowserAnnotationAnchorsScript,
  parseResolvedBrowserAnnotationAnchors,
  type BrowserAnnotationAnchorRequest,
  type BrowserResolvedAnnotationAnchor
} from '../../../shared/browser-annotation-anchor-resolution'
import { BROWSER_ANNOTATION_VIEWPORT_BRIDGE_WORLD_ID } from '../../../shared/browser/annotations/browser-annotation-viewport-bridge'
import { clampGrabSelectedText } from './browser-grab-payload'
import { requestGrabExecution } from './grab-guest-execution'

/** Re-finds saved notes' elements after a reload; runs isolated so page scripts cannot spoof it. */
export async function resolveAnnotationAnchors(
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
export async function readGrabSelectedText(guest: Electron.WebContents): Promise<string | null> {
  try {
    const execution = await requestGrabExecution(guest, '', {
      overlayAction: { action: 'readSelectedText' }
    })
    return execution.ok ? clampGrabSelectedText(execution.value) : null
  } catch {
    return null
  }
}
