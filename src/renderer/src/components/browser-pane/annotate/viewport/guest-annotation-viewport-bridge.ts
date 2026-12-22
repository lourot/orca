import {
  getBrowserAnnotationPayloads,
  type BrowserGrabPayload,
  type BrowserPageAnnotation
} from '../../../../../../shared/browser/element-grab/browser-grab-types'
import { BROWSER_ANNOTATION_VIEWPORT_BRIDGE_MAX_MARKERS } from '../../../../../../shared/browser/annotations/browser-annotation-viewport-bridge-contract'
import type { BrowserResolvedAnnotationAnchor } from '../../../../../../shared/browser-annotation-anchor-resolution'
import { browserAnnotationMatchesPageUrl } from './browser-annotation-page-url'
import {
  ipcBrowserGuestToolsTransport,
  type BrowserGuestToolsTransport
} from '../browser-guest-tools-transport'

// Guest-rendered badges track scrolling without a renderer message per frame.
export function syncGuestAnnotationViewportBridge({
  toolTargetId,
  annotations,
  currentDocument,
  anchors,
  pendingPayload,
  selectedPayloads = [],
  surfaceActive,
  token,
  transport = ipcBrowserGuestToolsTransport
}: {
  toolTargetId: string
  annotations: BrowserPageAnnotation[]
  /** Without a URL, every marker id counts (previews capture no page URL). */
  currentDocument?: { markerIds: readonly string[]; url?: string }
  /** Notes re-found by selector in the current document; their geometry wins. */
  anchors?: Record<string, BrowserResolvedAnnotationAnchor>
  pendingPayload: BrowserGrabPayload | null
  selectedPayloads?: readonly BrowserGrabPayload[]
  surfaceActive: boolean
  token: string
  transport?: BrowserGuestToolsTransport
}): void {
  // Why: existing badges render in-guest for smooth scroll; only the pending dialog needs viewport messages.
  const eligibleIds = currentDocument ? new Set(currentDocument.markerIds) : null
  // Keep tray numbering even when earlier notes belong to retired documents.
  const annotationMarkers = annotations.flatMap((annotation, index) => {
    const anchor = anchors?.[annotation.id]
    if (anchor) {
      return [
        {
          id: annotation.id,
          index,
          label: String(index + 1),
          kind: 'annotation' as const,
          isFixed: anchor.isFixed,
          rectPage: anchor.rectPage,
          rectViewport: anchor.rectViewport
        }
      ]
    }
    if (
      currentDocument &&
      (!eligibleIds?.has(annotation.id) ||
        (currentDocument.url !== undefined &&
          !browserAnnotationMatchesPageUrl(
            annotation.payload.page.sanitizedUrl,
            currentDocument.url
          )))
    ) {
      return []
    }
    const payloads = getBrowserAnnotationPayloads(annotation)
    return payloads.map((item, itemIndex) => ({
      id: payloads.length > 1 ? `${annotation.id}:${itemIndex}` : annotation.id,
      index,
      label: payloads.length > 1 ? `${index + 1}.${itemIndex + 1}` : String(index + 1),
      kind: 'annotation' as const,
      isFixed: item.target.isFixed === true,
      rectPage: item.target.rectPage,
      rectViewport: item.target.rectViewport
    }))
  })
  const selectionMarkers = selectedPayloads.map((item, index) => ({
    id: `selection:${index}:${item.page.capturedAt}`,
    index,
    label: String(index + 1),
    kind: 'selection' as const,
    isFixed: item.target.isFixed === true,
    rectPage: item.target.rectPage,
    rectViewport: item.target.rectViewport
  }))
  // One marker over the cap would reject the whole sync, pending card tracking included.
  const markers = [...selectionMarkers, ...annotationMarkers].slice(
    0,
    BROWSER_ANNOTATION_VIEWPORT_BRIDGE_MAX_MARKERS
  )
  void transport
    .setAnnotationViewportBridge({
      browserPageId: toolTargetId,
      emitViewport: pendingPayload !== null,
      enabled: surfaceActive && (pendingPayload !== null || markers.length > 0),
      markers,
      selectionId: pendingPayload?.page.capturedAt,
      token
    })
    .catch(() => {
      // The viewport bridge is visual-only; stale markers beat breaking the surface on a destroyed guest.
    })
}
