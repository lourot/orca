import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useAppStore } from '@/store/index'
import {
  isBrowserAnnotationPageFull,
  type BrowserAnnotationIntent,
  type BrowserGrabPayload,
  type GrabIntent
} from '../../../../../../shared/browser/element-grab/browser-grab-types'
import { copyGrabPayloadsText, copyGrabPayloadText } from './grab-text-copy'
import { addSelectedPayload } from './browser-multi-selection'
import { useBrowserPageGrabMultiSelection } from './use-browser-page-grab-multi-selection'
import { browserAnnotationLimitMessage } from '../delivery/browser-annotation-limit-message'
import {
  createBrowserAnnotationId,
  createBrowserAnnotationPayload,
  DEFAULT_BROWSER_ANNOTATION_PRIORITY
} from '../describe-page/browser-annotation-geometry'
import { useBrowserPageAnnotationViewportTracking } from './use-browser-page-annotation-viewport-tracking'
import { runBrowserGrabActionShortcut } from './browser-page-grab-action'
import { grabToastPositionIn } from './browser-grab-toast-position'
import { useGrabIdleTimeoutNotice } from './use-grab-idle-timeout-notice'
import { usePendingAnnotationDraft } from './use-pending-annotation-draft'
import { useGrabScreenshotCopy } from './use-grab-screenshot-copy'
import type {
  BrowserPageGrabAnnotations,
  BrowserPageGrabAnnotationsOptions
} from '../../describe-page/browser-page-types'

export function useBrowserPageGrabAnnotations({
  browserTabId,
  toolTargetId = browserTabId,
  isActive,
  grab,
  containerRef,
  trackingContainer,
  trackingScroller,
  guestSurfaceRef,
  setBrowserOverlayViewport,
  browserAnnotationsLength
}: BrowserPageGrabAnnotationsOptions): BrowserPageGrabAnnotations {
  const mountedRef = useMountedRef()
  const toolTargetIdRef = useRef(toolTargetId)
  const [grabIntent, setGrabIntent] = useState<GrabIntent>('copy')
  const grabIntentRef = useRef(grabIntent)
  const draft = usePendingAnnotationDraft(browserTabId)
  const { pendingAnnotationPayload, setPendingAnnotationPayload, pendingAnnotationPayloadRef } =
    draft
  // Place the toast beside the selected element without covering it.
  const [grabToast, setGrabToast] = useState<BrowserPageGrabToastState | null>(null)
  const grabRef = useRef(grab)
  const grabPayloadRef = useRef(grab.payload)
  const browserAnnotationsLengthRef = useRef(browserAnnotationsLength)

  useLayoutEffect(() => {
    browserAnnotationsLengthRef.current = browserAnnotationsLength
    toolTargetIdRef.current = toolTargetId
    grabIntentRef.current = grabIntent
    pendingAnnotationPayloadRef.current = pendingAnnotationPayload
    grabRef.current = grab
    grabPayloadRef.current = grab.payload
  }, [browserAnnotationsLength, grab, grabIntent, pendingAnnotationPayload, toolTargetId])
  // Why: Radix fires onOpenChange(false) before onSelect, so this flag lets onOpenChange skip the rearm that would clear the payload first.
  const grabMenuActionTakenRef = useRef(false)
  const recordFeatureInteraction = useAppStore((s) => s.recordFeatureInteraction)
  const addBrowserPageAnnotation = useAppStore((s) => s.addBrowserPageAnnotation)

  const { clearGrabToast, showGrabToast, showGrabScreenshotToast, ...toastState } =
    useGrabToastState({
      mountedRef,
      containerRef,
      guestSurfaceRef,
      grabRef,
      grabIntentRef,
      pendingAnnotationPayloadRef,
      claimGrabToast
    })

  const dismissGrabToast = useCallback(() => {
    claimGrabToast()
    clearTimeout(grabToastTimerRef.current)
    setGrabToast(null)
    // Why: only rearm while 'confirming'; if a C/S shortcut already rearmed (state 'armed'), skip to avoid a double-rearm race.
    if (
      grabRef.current.state === 'confirming' &&
      !(grabIntentRef.current === 'annotate' && pendingAnnotationPayloadRef.current)
    ) {
      grabRef.current.rearm()
    }
  }, [claimGrabToast])

  const showGrabToast = useCallback(
    (message: string, type: 'success' | 'error', payload?: BrowserGrabPayload | null) => {
      if (!mountedRef.current) {
        return
      }
      const position = grabToastPositionIn(payload, containerRef, webviewRef)
      claimGrabToast()
      clearTimeout(grabToastTimerRef.current)
      setGrabToast({ message, type, ...position, payload: payload ?? null })
      grabToastTimerRef.current = setTimeout(() => dismissGrabToast(), 2000)
    },
    [claimGrabToast, containerRef, dismissGrabToast, mountedRef, webviewRef]
  )

  const showGrabScreenshotToast = useCallback(
    (copied: boolean, payload: BrowserGrabPayload): void =>
      copied
        ? showGrabToast(screenshottedGrabToastMessage(), 'success', payload)
        : showGrabToast(imageCopyFailedMessage(), 'error', payload),
    [showGrabToast]
  )

  // The picker supports clipboard copying and independently dismissible annotation drafts.
  useEffect(() => {
    if (grab.state !== 'confirming' || !grab.payload) {
      return
    }
    if (grabIntent === 'annotate') {
      // The store refuses notes past the cap, so say so before the user writes one.
      if (
        grabPayloadRef.current === grab.payload &&
        isBrowserAnnotationPageFull(browserAnnotationsLengthRef.current)
      ) {
        showGrabToast(browserAnnotationLimitMessage(), 'error', grab.payload)
        return
      }
      // Loading may cancel the selection before React accepts this pending snapshot.
      const matched = grabPayloadRef.current === grab.payload
      if (matched) {
        const nextSelection =
          selectedPayloadsRef.current.length > 0
            ? addSelectedPayload(selectedPayloadsRef.current, grab.payload).list
            : [grab.payload]
        setSelectedPayloads(nextSelection)
      }
      setPendingAnnotationPayload(() => (matched ? grab.payload : null))
      // The live box measured for the previous selection must not place this one's card.
      setBrowserOverlayViewport(forgetBrowserOverlayTarget)
      return
    }
    if (!grab.contextMenu) {
      if (selectedPayloadsRef.current.length > 0) {
        const nextSelection = addSelectedPayload(selectedPayloadsRef.current, grab.payload).list
        setSelectedPayloads(nextSelection)
        copyGrabPayloadsText(nextSelection, showGrabToast)
      } else {
        copyGrabPayloadText(grab.payload, showGrabToast)
      }
      recordFeatureInteraction('browser-grab')
    }
  }, [
    grab.state,
    grab.payload,
    grab.contextMenu,
    grabIntent,
    recordFeatureInteraction,
    selectedPayloadsRef,
    setBrowserOverlayViewport,
    setSelectedPayloads,
    showGrabToast
  ])

  useGrabIdleTimeoutNotice(grab.idleTimeoutCount, isActive, grabIntentRef)

  useBrowserPageAnnotationViewportTracking({
    isActive,
    pendingAnnotation: draft.unanchored ? null : pendingAnnotationPayload,
    annotationCount: browserAnnotationsLength,
    container: trackingContainer ?? containerRef.current,
    scroller:
      trackingScroller ??
      containerRef.current?.querySelector<HTMLDivElement>('[data-browser-page-scroller]') ??
      null,
    setBrowserOverlayViewport
  })

  const startGrabIntent = useCallback(
    (nextIntent: GrabIntent): void => {
      recordFeatureInteraction('browser-grab')
      if (nextIntent === 'annotate') {
        recordFeatureInteraction('browser-annotations')
      }
      if (grabIntent !== nextIntent) {
        // The last tool's feedback (and the rearm its timer would do) must not land on the new tool's pick.
        clearGrabToast()
      }
      if (grab.state === 'confirming' && grabIntent !== nextIntent) {
        pendingAnnotationPayloadRef.current = null
        setPendingAnnotationPayload(null)
        setGrabIntent(nextIntent)
        grab.rearm()
        return
      }
      setGrabIntent(nextIntent)
      if (nextIntent === 'copy') {
        setPendingAnnotationPayload(null)
      }
      if (grab.state === 'idle' || grab.state === 'error' || grabIntent === nextIntent) {
        grab.toggle()
      }
    },
    [clearGrabToast, grab, grabIntent, recordFeatureInteraction]
  )

  // C / S copy the hovered element without clicking: extract via IPC while armed/awaiting, else use the captured payload.
  const handleGrabActionShortcut = useCallback(
    (key: 'c' | 's'): void => {
      if (key === 'c' && selectedPayloadsRef.current.length > 0) {
        handleCopySelectedElements()
        return
      }
      runBrowserGrabActionShortcut({
        // A hover read resolves later; drop it if the user left Grab or the page changed meanwhile.
        isStillCurrent: grabHoverStillCurrent(grabSessionRef, mountedRef),
        key,
        grabIntent,
        grab,
        grabPayloadRef,
        toolTargetIdRef,
        recordFeatureInteraction,
        showGrabToast,
        copyGrabScreenshot: (dataUrl, payload) =>
          copyGrabScreenshot(dataUrl, (copied) => showGrabScreenshotToast(copied, payload))
      })
    },
    [
      copyGrabScreenshot,
      grab,
      grabIntent,
      handleCopySelectedElements,
      mountedRef,
      recordFeatureInteraction,
      selectedPayloadsRef,
      showGrabScreenshotToast,
      showGrabToast
    ]
  )

  const { handleGrabCopy, handleGrabCopyScreenshot } = useGrabCopyHandlers({
    grab,
    grabPayloadRef,
    grabMenuActionTakenRef,
    recordFeatureInteraction,
    showGrabToast,
    showGrabScreenshotToast,
    copyGrabScreenshot,
    copiedMessage: copiedGrabToastMessage
  })

  const handleAddBrowserAnnotation = useCallback(
    async (comment: string, intent: BrowserAnnotationIntent, imagePaths: string[] = []) => {
      const payload = pendingAnnotationPayloadRef.current
      if (!payload) {
        return
      }
      // A draft kept across a reload has old geometry; the note is found again by selector.
      const added = await draft.resolveAdd(payload, toolTargetIdRef.current)
      if (!added) {
        return
      }
      addBrowserPageAnnotation(
        {
          id: createBrowserAnnotationId(),
          browserPageId: browserTabId,
          comment,
          intent,
          priority: DEFAULT_BROWSER_ANNOTATION_PRIORITY,
          createdAt: new Date().toISOString(),
          payload: createBrowserAnnotationPayload(added.latest),
          ...(imagePaths.length > 0 ? { imagePaths } : {})
        },
        { measured: added.measured }
      )
      recordFeatureInteraction('browser-annotations')
      pendingAnnotationPayloadRef.current = null
      setPendingAnnotationPayload(null)
      showGrabToast(annotationAddedGrabToastMessage(), 'success', added.measured ? payload : null)
      // The reload already ended that pick; re-arming would start one the user did not ask for.
      if (added.measured) {
        grab.rearm()
      }
    },
    [addBrowserPageAnnotation, browserTabId, draft, grab, recordFeatureInteraction, showGrabToast]
  )

  const handleCancelPendingBrowserAnnotation = useCallback((): void => {
    pendingAnnotationPayloadRef.current = null
    setPendingAnnotationPayload(null)
    setSelectedPayloads([])
    if (grabIntent === 'annotate' && grab.state === 'confirming') {
      grab.rearm()
    }
  }, [grab, grabIntent, setSelectedPayloads])

  const cancelPendingBrowserCapture = useCallback((): void => {
    clearGrabToast()
    grabRef.current.cancel()
    pendingAnnotationPayloadRef.current = null
    grabPayloadRef.current = null
    setPendingAnnotationPayload(null)
    setSelectedPayloads([])
  }, [clearGrabToast, setSelectedPayloads])

  const detachPendingBrowserCapture = useCallback(
    () => draft.detach(cancelPendingBrowserCapture),
    [draft, cancelPendingBrowserCapture]
  )

  return {
    pendingAnchoredAnnotationPayload: draft.unanchored ? null : pendingAnnotationPayload,
    grabIntent,
    startGrabIntent,
    pendingAnnotationPayload,
    pendingAnnotationUnanchored: draft.unanchored,
    setPendingAnnotationPayload,
    selectedPayloads,
    handleCopySelectedElements,
    ...restMultiSelection,
    ...toastState,
    copyGrabScreenshot,
    handleGrabCopy,
    handleGrabCopyScreenshot,
    grabMenuActionTakenRef,
    handleAddBrowserAnnotation,
    handleCancelPendingBrowserAnnotation,
    cancelPendingBrowserCapture,
    detachPendingBrowserCapture,
    handleGrabActionShortcut
  }
}
