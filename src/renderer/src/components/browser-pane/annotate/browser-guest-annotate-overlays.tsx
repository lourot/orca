import type { BrowserGrabPayload } from '../../../../../shared/browser/element-grab/browser-grab-types'
import { useHeldGrabAction } from './palette/use-held-grab-action'
import { useCallback, useEffect, useState } from 'react'
import { registerAnnotateEscapeInterceptor } from './palette/annotate-escape-interceptor'
import { useAnnotateKeyPage } from './palette/use-annotate-key-page'
import { useHeldGrabPick } from './palette/use-held-grab-pick'
import { useNotesTrayPlacement } from './palette/use-notes-tray-placement'
import { returnFocusAfterNotesClose } from './palette/palette-focus-and-fit'
import { createPortal } from 'react-dom'
import type { RefObject } from 'react'
import { GrabConfirmationMenu } from './grab/grab-confirmation-menu'
import { useTranslate } from '@/i18n/use-translate'
import { MarkupOverlay } from './MarkupOverlay'
import type { MarkupModeController } from './useMarkupMode'
import type { GrabModeHook } from './useGrabMode'
import {
  getBrowserOverlayAnchor,
  getPaneCenterOverlayAnchor,
  type BrowserOverlayViewport
} from '../describe-page/browser-annotation-geometry'
import { BrowserPageAnnotationTray } from './browser-page-annotation-tray'
import { BrowserPageGrabToast } from './browser-page-grab-toast'
import { PendingBrowserAnnotationCard } from './pending-browser-annotation-card'
import { useBrowserAnnotationDraftSync } from './use-browser-annotation-draft-sync'
import { DetachedBrowserNotesButton, useDetachedBrowserNoteCount } from './detached-browser-notes'
import { browserAnnotationMatchesPageUrl } from './browser-annotation-page-url'
import { useAppStore } from '@/store'
import type { useBrowserPageAnnotationSend } from './use-browser-page-annotation-send'
import type { useBrowserPageGrabAnnotations } from './use-browser-page-grab-annotations'

/** Pair guest tools with all their result overlays so every surface that arms a picker can display its result. */
export function BrowserGuestAnnotateOverlays({
  markup,
  grab,
  annotationSend,
  grabAnnotations,
  containerRef,
  markupPortalContainer,
  markupControlsContainer,
  guestSurfaceRef,
  browserOverlayViewport,
  worktreeId,
  pageId,
  currentUrl
}: {
  markup?: MarkupModeController
  grab: GrabModeHook
  annotationSend: ReturnType<typeof useBrowserPageAnnotationSend>
  grabAnnotations: ReturnType<typeof useBrowserPageGrabAnnotations>
  containerRef: RefObject<HTMLDivElement | null>
  markupPortalContainer?: HTMLDivElement | null
  markupControlsContainer?: HTMLDivElement | null
  guestSurfaceRef: RefObject<OverlayRectSource | null>
  browserOverlayViewport: BrowserOverlayViewport
  worktreeId: string
  /** The page notes from closed pages can be added to. */
  pageId: string
  currentUrl?: string
  toolSwitch?: BrowserAnnotateToolSwitch
  /** False on blank tabs, where the picker and Draw have nothing to work on. */
  canPickElements?: boolean
  /** Only where the A/G/D keys are wired. */
  showPaletteKeyHints?: boolean
  /** Why the tools can't be used (a failed load); the palette's disabled tools say it. */
  toolsUnavailableReason?: string
  isActive: boolean
}): React.JSX.Element {
  const detachedNoteCount = useDetachedBrowserNoteCount(worktreeId)
  // Optional reads: pane suites mock partial stores without these maps.
  const anchors = useAppStore((s) => s.browserAnnotationAnchorsByPageId?.[pageId])
  const markerIds = useAppStore((s) => s.browserAnnotationMarkerIdsByPageId?.[pageId])
  const detachedNotes =
    detachedNoteCount > 0 ? (
      <DetachedBrowserNotesButton
        worktreeId={worktreeId}
        count={detachedNoteCount}
        attachToPageId={pageId}
        showLabel
      />
    ) : null
  const t = useTranslate()
  const [drawSlot, setDrawSlot] = useState<HTMLElement | null>(null)
  const [drawDensity, setDrawDensity] = useState<MarkupPaletteDensity>('full')
  const [drawPopupPlacement, setDrawPopupPlacement] = useState<{
    side: 'top' | 'bottom'
    offset: number
  }>({ side: 'top', offset: 6 })
  const [notesRevealSignal, setNotesRevealSignal] = useState(0)
  const [notesOpen, setNotesOpen] = useState(false)
  const notesPlacement = useNotesTrayPlacement(containerRef, notesOpen)
  const {
    pendingAnnotationPayload,
    pendingAnnotationUnanchored,
    handleAddBrowserAnnotation,
    handleCancelPendingBrowserAnnotation,
    grabIntent,
    grabMenuActionTakenRef,
    handleGrabCopy,
    handleGrabCopyScreenshot,
    grabToast,
    grabToastTimerRef,
    dismissGrabToast,
    copyGrabScreenshot,
    setGrabToast
  } = grabAnnotations
  const pendingDraft = useBrowserAnnotationDraftSync(pageId, pendingAnnotationPayload)
  const markupTarget = markupPortalContainer ?? containerRef.current
  const {
    browserAnnotations,
    annotationTraySendOpen,
    handleAnnotationTraySendOpenChange,
    activeGroupId,
    browserAnnotationsPrompt,
    includePageDetails,
    handleIncludePageDetailsChange,
    handleBrowserAnnotationsSentToAgent,
    handleBrowserAnnotationsHandedOff,
    canSendBrowserAnnotations,
    handleCopyBrowserAnnotations,
    browserAnnotationsCopied,
    createBrowserAnnotationsClearRequest,
    sendableAnnotationCount,
    handleDeleteBrowserAnnotation,
    handleUpdateBrowserAnnotation
  } = annotationSend

  const activeTool = toolSwitch?.activeTool ?? null
  const drafts = useBrowserAnnotationDrafts(activeTool !== null)
  if (activeTool !== 'annotate' && notesOpen) {
    setNotesOpen(false)
  }
  // Esc closes an open list first (from the palette, the list or the page) and hands focus back to the chip;
  // the next Esc leaves the mode. The picker asks this interceptor before exiting.
  const notesPageId = toolSwitch?.toolTargetId ?? grab.browserPageId ?? ''
  useAnnotateKeyPage({
    pageId: notesPageId,
    containerRef,
    markupPortalContainer,
    paletteToolActive: activeTool !== null,
    grabActive: grab.state !== 'idle',
    markupActive: markup?.isActive === true
  })
  useEffect(() => {
    if (!notesOpen) {
      return
    }
    return registerAnnotateEscapeInterceptor(notesPageId, () => {
      setNotesOpen(false)
      returnFocusAfterNotesClose(containerRef.current)
      return true
    })
  }, [containerRef, notesOpen, notesPageId])
  const pendingDraftKey = pendingAnnotationPayload
    ? browserAnnotationDraftKey(pendingAnnotationPayload)
    : null
  const { set: setDraft } = drafts
  const onPendingDraftChange = useCallback(
    (draft: BrowserAnnotationDraft): void => {
      if (pendingDraftKey !== null) {
        setDraft(pendingDraftKey, draft)
      }
    },
    [pendingDraftKey, setDraft]
  )
  const { payload: paletteHeldPayload, retire: retireHeldPick } = useHeldGrabPick({
    grab,
    grabIntent,
    activeTool,
    owner: toolSwitch?.drawOwner ?? notesPageId,
    pageId: notesPageId,
    currentUrl
  })
  const heldPayload = toolSwitch
    ? paletteHeldPayload
    : grab.state === 'confirming' && grabIntent === 'copy'
      ? grab.payload
      : null
  const retirePick = useCallback(
    (payload: BrowserGrabPayload) => {
      retireHeldPick(payload)
      if (!toolSwitch && grab.payload === payload) {
        grab.cancel()
      }
    },
    [grab, retireHeldPick, toolSwitch]
  )
  const runPaletteGrabAction = useHeldGrabAction(
    heldPayload,
    notesPageId,
    retirePick,
    grab.transport
  )
  // Leaving the mode with the Send menu open must not leave its agent-target mode behind.
  const { annotationBannerSendOpen, handleAnnotationBannerSendOpenChange } = annotationSend
  useEffect(() => {
    if (toolSwitch && activeTool === null && annotationBannerSendOpen) {
      handleAnnotationBannerSendOpenChange(false)
    }
  }, [activeTool, annotationBannerSendOpen, handleAnnotationBannerSendOpenChange, toolSwitch])
  const paletteHint = activeTool
    ? browserAnnotatePaletteHint({
        t,
        activeTool,
        grab,
        grabIntent,
        hasPendingAnnotation: pendingAnnotationPayload !== null,
        selectedElementsCount: selectedPayloads.length,
        browserAnnotationsLength: browserAnnotations.length,
        drawWaitingForPage: toolSwitch?.drawWaitingForPage ?? false,
        canNavigateDom: Boolean(grabAnnotations.handleNavigateGrabSelection)
      })
    : null

  return (
    <>
      {activeTool && paletteHint && toolSwitch ? (
        <BrowserAnnotateToolPalette
          boundsRef={containerRef}
          // Only browser pages mirror Alt from a focused page; the preview's guest forwards no keys.
          pageId={showPaletteKeyHints ? toolSwitch.toolTargetId : null}
          ownerPageId={toolSwitch.toolTargetId}
          labelAvoidFrameRef={
            grab.transport === ipcBrowserGuestToolsTransport ? guestSurfaceRef : undefined
          }
          activeTool={activeTool}
          onSelectTool={toolSwitch.selectTool}
          onDone={toolSwitch.exit}
          canPickElements={canPickElements}
          unavailableReason={toolsUnavailableReason}
          showKeyHints={showPaletteKeyHints}
          drawWaitingForPage={toolSwitch?.drawWaitingForPage ?? false}
          drawHasActions={markup?.baseImage !== null}
          hint={paletteHint.text}
          hintIsError={paletteHint.isError}
          hintKeepsWhenCompact={paletteHint.keepWhenCompact === true}
          annotateActions={
            browserAnnotations.length > 0
              ? (short, popupSide, tooltipOffset) => (
                  <BrowserAnnotatePaletteNotes
                    count={browserAnnotations.length}
                    short={short}
                    popupSide={popupSide}
                    tooltipOffset={tooltipOffset}
                    notesOpen={notesOpen}
                    onShowNotes={() => {
                      if (notesOpen) {
                        setNotesOpen(false)
                        return
                      }
                      setNotesOpen(true)
                      setNotesRevealSignal((signal) => signal + 1)
                    }}
                    sendOpen={annotationBannerSendOpen}
                    onSendOpenChange={handleAnnotationBannerSendOpenChange}
                    sendDisabled={!browserAnnotationsPrompt}
                    sendMenu={
                      <BrowserAnnotationSendMenuContent
                        worktreeId={worktreeId}
                        groupId={activeGroupId ?? worktreeId}
                        prompt={browserAnnotationsPrompt}
                        includePageDetails={includePageDetails}
                        onIncludePageDetailsChange={handleIncludePageDetailsChange}
                        onPromptDelivered={handleBrowserAnnotationsSentToAgent}
                        onPromptHandedOff={handleBrowserAnnotationsHandedOff}
                        canSendPrompt={canSendBrowserAnnotations}
                      />
                    }
                  />
                )
              : null
          }
          // Copied belongs to the pick it copied; a new pick within the toast's 2 s starts fresh.
          grabCopyDone={grabToast?.copied === true && grabToast.payload === heldPayload}
          grabPicked={heldPayload !== null || selectedPayloads.length > 0}
          grabCanScreenshot={Boolean(
            heldPayload?.screenshot?.dataUrl?.startsWith('data:image/png;')
          )}
          onGrabCopy={() => {
            if (selectedPayloads.length > 0) {
              handleCopySelectedElements?.()
              return
            }
            if (heldPayload) {
              runPaletteGrabAction(() => {
                handleGrabCopy(heldPayload)
                grabMenuActionTakenRef.current = false
              })
            }
          }}
          onGrabScreenshot={() => {
            if (heldPayload) {
              runPaletteGrabAction(() => {
                handleGrabCopyScreenshot(heldPayload)
                grabMenuActionTakenRef.current = false
              })
            }
          }}
          onDrawSlotChange={setDrawSlot}
          onDrawDensityChange={setDrawDensity}
          onDrawPopupPlacementChange={setDrawPopupPlacement}
          isActive={isActive}
        />
      ) : null}
      {markup?.isActive && markup.baseImage && markupTarget
        ? createPortal(
            <MarkupOverlay
              key={toolSwitch?.drawSession ?? 0}
              baseImage={markup.baseImage}
              busy={markup.state === 'composing'}
              onComplete={(input) => void markup.complete(input)}
              // Esc and Cancel go through the switch, so a discarded drawing can be undone.
              onCancel={toolSwitch ? toolSwitch.exit : markup.cancel}
              controlsContainer={markupControlsContainer}
              paletteSlot={toolSwitch ? drawSlot : undefined}
              ownerPageId={toolSwitch?.toolTargetId ?? notesPageId}
              paletteDensity={drawDensity}
              palettePopupSide={drawPopupPlacement.side}
              paletteTooltipOffset={drawPopupPlacement.offset}
              initialShapes={toolSwitch?.restoredShapes}
              onShapesChange={toolSwitch?.reportShapes}
            />,
            markupTarget
          )
        : null}
      {pendingAnnotationPayload ? (
        <PendingBrowserAnnotationCard
          payload={pendingAnnotationPayload}
          worktreeId={worktreeId}
          resolveAnchor={(cardHeight) =>
            pendingAnnotationUnanchored
              ? getPaneCenterOverlayAnchor(containerRef.current)
              : getBrowserOverlayAnchor(
                  pendingAnnotationPayload,
                  containerRef.current,
                  webviewRef.current,
                  browserOverlayViewport,
                  cardHeight
                )
          }
          portalContainer={containerRef.current}
          initialDraft={pendingDraft.initialDraft}
          onDraftChange={pendingDraft.onDraftChange}
          onAdd={handleAddBrowserAnnotation}
          onCancel={handleCancelPendingBrowserAnnotation}
        />
      ) : null}
      {browserAnnotations.length > 0 ? (
        <BrowserPageAnnotationTray
          revealSignal={notesRevealSignal}
          placement={notesPlacement}
          onDismiss={
            activeTool === null
              ? undefined
              : () => {
                  setNotesOpen(false)
                  containerRef.current
                    ?.querySelector<HTMLElement>('[data-browser-annotate-notes-chip]')
                    ?.focus({ preventScroll: true })
                }
          }
          browserAnnotations={browserAnnotations}
          currentUrl={currentUrl}
          isNotFound={(annotation) =>
            // Only once resolution ran for this document, and only for notes taken on it.
            anchors !== undefined &&
            !anchors[annotation.id] &&
            !markerIds?.includes(annotation.id) &&
            (currentUrl === undefined ||
              browserAnnotationMatchesPageUrl(annotation.payload.page.sanitizedUrl, currentUrl))
          }
          annotationTraySendOpen={annotationTraySendOpen}
          handleAnnotationTraySendOpenChange={handleAnnotationTraySendOpenChange}
          worktreeId={worktreeId}
          activeGroupId={activeGroupId}
          browserAnnotationsPrompt={browserAnnotationsPrompt}
          includePageDetails={includePageDetails}
          handleIncludePageDetailsChange={handleIncludePageDetailsChange}
          handleBrowserAnnotationsSentToAgent={handleBrowserAnnotationsSentToAgent}
          handleBrowserAnnotationsHandedOff={handleBrowserAnnotationsHandedOff}
          canSendBrowserAnnotations={canSendBrowserAnnotations}
          handleCopyBrowserAnnotations={handleCopyBrowserAnnotations}
          browserAnnotationsCopied={browserAnnotationsCopied}
          createBrowserAnnotationsClearRequest={createBrowserAnnotationsClearRequest}
          sendableAnnotationCount={sendableAnnotationCount}
          handleDeleteBrowserAnnotation={handleDeleteBrowserAnnotation}
          handleUpdateBrowserAnnotation={handleUpdateBrowserAnnotation}
          detachedNotes={detachedNotes}
        />
      ) : detachedNotes ? (
        <div className="absolute right-3 bottom-3 z-30 rounded-lg border border-border bg-popover px-2.5 py-1.5 text-popover-foreground shadow-[0_10px_24px_rgba(0,0,0,0.18)]">
          {detachedNotes}
        </div>
      ) : null}
      <GrabConfirmationMenu
        grab={grab}
        payload={heldPayload}
        menuActionTakenRef={grabMenuActionTakenRef}
        containerRef={containerRef}
        guestSurfaceRef={guestSurfaceRef}
        onCopy={() => {
          if (heldPayload) {
            runPaletteGrabAction(() => handleGrabCopy(heldPayload))
          }
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            aria-hidden
            tabIndex={-1}
            className="pointer-events-none absolute size-px opacity-0"
            style={(() => {
              if (!grab.payload) {
                return { left: 0, top: 0 }
              }
              const rect = grab.payload.target.rectViewport
              const webview = webviewRef.current
              const webviewRect = webview?.getBoundingClientRect()
              const cRect = containerRef.current?.getBoundingClientRect()
              const offsetX = (webviewRect?.left ?? 0) - (cRect?.left ?? 0)
              const offsetY = (webviewRect?.top ?? 0) - (cRect?.top ?? 0)
              const scale =
                webviewRect && grab.payload.page.viewportWidth > 0
                  ? webviewRect.width / grab.payload.page.viewportWidth
                  : 1
              return {
                left: offsetX + (rect.x + rect.width / 2) * scale,
                top: offsetY + (rect.y + rect.height / 2) * scale
              }
            })()}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={4}>
          <DropdownMenuItem onSelect={handleGrabCopy}>
            <Copy className="size-3.5" />
            {t('auto.components.browser.pane.BrowserPane.c2ef0359b9', 'Copy Contents')}
            <DropdownMenuShortcut>C</DropdownMenuShortcut>
          </DropdownMenuItem>
          {grab.payload?.screenshot?.dataUrl?.startsWith('data:image/png;base64,') ? (
            <DropdownMenuItem onSelect={handleGrabCopyScreenshot}>
              <Image className="size-3.5" />
              {t('auto.components.browser.pane.BrowserPane.1ded0d3168', 'Copy Screenshot')}
              <DropdownMenuShortcut>S</DropdownMenuShortcut>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              grabMenuActionTakenRef.current = true
              grab.cancel()
            }}
          >
            {t('auto.components.browser.pane.BrowserPane.fa6ea61de3', 'Cancel')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Inline toast bubble; flips above the element when near the viewport bottom so it doesn't occlude it. */}
      {grabToast ? (
        <BrowserPageGrabToast
          grabToast={grabToast}
          grabToastTimerRef={grabToastTimerRef}
          dismissGrabToast={dismissGrabToast}
          copyGrabScreenshot={copyGrabScreenshot}
          setGrabToast={setGrabToast}
        />
      ) : null}
    </>
  )
}
