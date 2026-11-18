import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { createNonSecureContextUuid as createBrowserUuid } from '../../../../../shared/non-secure-context-uuid'
import { useShortcutLabel } from '@/hooks/useShortcutLabel'
import { syncGuestAnnotationViewportBridge } from '@/components/browser-pane/annotate/guest-annotation-viewport-bridge'
import { consumeBrowserAnnotationViewportMessage } from '@/components/browser-pane/annotate/browser-annotation-viewport-message'
import { useBrowserPageAnnotationSend } from '@/components/browser-pane/annotate/use-browser-page-annotation-send'
import { useBrowserPageGrabAnnotations } from '@/components/browser-pane/annotate/use-browser-page-grab-annotations'
import { useBrowserPageMarkupCapture } from '@/components/browser-pane/annotate/use-browser-page-markup-capture'
import { useGrabMode } from '@/components/browser-pane/annotate/useGrabMode'
import {
  useBrowserAnnotationAnchorResolution,
  useBrowserAnnotationMarkerIds
} from '@/components/browser-pane/annotate/resolve-browser-annotation-anchors'
import type { BrowserOverlayViewport } from '@/components/browser-pane/describe-page/browser-annotation-geometry'
import type { BrowserChromeElementTools } from '@/components/browser-pane/assemble-chrome/browser-chrome-toolbar'

/** Use the stable browser page ID for annotations and tools so replacing the guest grant preserves both. */
export function useDocPreviewGuestTools({
  previewId,
  worktreeId,
  grantId,
  webviewRef,
  containerRef,
  toolsReady,
  isActive,
  documentGeneration
}: {
  previewId: string
  worktreeId: string
  grantId: string | null
  webviewRef: MutableRefObject<Electron.WebviewTag | null>
  containerRef: MutableRefObject<HTMLDivElement | null>
  toolsReady: boolean
  isActive: boolean
  documentGeneration: number
}) {
  const markup = useBrowserPageMarkupCapture(webviewRef)
  const tools = useBrowserGuestAnnotateTools({
    browserPageId: previewId,
    // No tool target exists before the first grant commits; do not queue requests for a page without a document.
    toolTargetId: grantId === null ? '' : previewId,
    worktreeId,
    isActive: toolsReady,
    // Nothing has painted on a loading or failed preview, so there is no element to pick.
    toolsDisabled: !toolsReady,
    markupIsActive: markup.isActive,
    paletteKeys: true,
    containerRef,
    guestSurfaceRef: webviewRef
  })

  const { browserAnnotations } = annotationSend
  const pendingAnnotationPayload = grabAnnotations.pendingAnnotationUnanchored
    ? null
    : grabAnnotations.pendingAnnotationPayload
  const markerIds = useBrowserAnnotationMarkerIds(previewId)
  // Previews capture no page URL, so every note of the preview is looked for.
  const anchors = useBrowserAnnotationAnchorResolution(
    previewId,
    toolsReady,
    undefined,
    toolTargetId
  )
  useEffect(() => {
    if (!toolTargetId) {
      return
    }
    syncGuestAnnotationViewportBridge({
      toolTargetId,
      annotations: browserAnnotations,
      // Only geometry measured in this document: a reload must not leave badges at stale spots.
      currentDocument: { markerIds: markerIds ?? [] },
      anchors,
      pendingPayload: pendingAnnotationPayload,
      surfaceActive: toolsReady,
      token: annotationViewportBridgeTokenRef.current
    })
  }, [anchors, browserAnnotations, markerIds, pendingAnnotationPayload, toolTargetId, toolsReady])

  const elementTools = useMemo<BrowserChromeElementTools>(
    () => ({
      activeIntent: grab.state !== 'idle' ? grabAnnotations.grabIntent : null,
      onStartIntent: grabAnnotations.startGrabIntent,
      // Nothing has painted on a loading or failed preview, so there is no element to pick.
      disabled: !toolsReady || markup.isActive,
      grabShortcutLabel: grabElementShortcut,
      annotationCount: browserAnnotations.length
    }),
    [
      browserAnnotations.length,
      grab.state,
      grabAnnotations.grabIntent,
      grabAnnotations.startGrabIntent,
      grabElementShortcut,
      markup.isActive,
      toolsReady
    ]
  )

  return {
    grab,
    markup,
    canPickElements: toolsReady,
    toolTargetId,
    documentKey: `${grantId ?? ''}\n${documentGeneration}`
  })
  useBrowserAnnotateKeys({
    browserTabId: toolTargetId,
    isActive: isActive && toolsReady,
    grabIsInteractive: tools.grab.state !== 'idle' && tools.grab.state !== 'error',
    markupIsActive: markup.isActive,
    annotateToolOn: toolSwitch.activeTool !== null,
    handleAnnotateToolKey: toolSwitch.selectToolByKey,
    handleGrabActionShortcut: tools.grabAnnotations.handleGrabActionShortcut
  })
  return {
    ...tools,
    toolSwitch,
    elementTools: { ...tools.elementTools, onStartIntent: toolSwitch.toggleTool },
    markup,
    handleAnnotationViewportMessage: tools.viewportBridge.handleViewportMessage,
    resetBrowserOverlayViewport: tools.viewportBridge.resetOverlayViewport
  }
}
