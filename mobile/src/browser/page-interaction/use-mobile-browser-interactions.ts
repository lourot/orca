import { useCallback, useMemo, useRef, type Dispatch, type SetStateAction } from 'react'
import {
  PanResponder,
  type GestureResponderEvent,
  type PanResponderGestureState
} from 'react-native'
import {
  createPinchGesture,
  MAX_ZOOM,
  MIN_ZOOM,
  updatePinchZoom,
  type PinchGesture
} from '../screencast/mobile-browser-frame-state'
import {
  clampBrowserZoomState,
  readLocalTouchPoint,
  type BrowserFrameGeometry,
  type BrowserZoomState
} from './browser-touch-geometry'
import { useMobileBrowserSelection } from './use-mobile-browser-selection'
import {
  useMobileBrowserCommands,
  type MobileBrowserCommandArgs
} from './use-mobile-browser-commands'
const TAP_SLOP = 16
const SCROLL_START_SLOP = 14
const LONG_PRESS_MS = 550
const WHEEL_INTERVAL_MS = 24

type PanGesture = { x: number; y: number; offsetX: number; offsetY: number }
type MobileBrowserInteractionArgs = MobileBrowserCommandArgs & {
  selectionStream: { current: { supported: boolean; shown: boolean } }
  dismissRef: { current: () => void }
  expectUrl: string
  clearLongPressTimer: () => void
  /** True while a dialog or prompt card covers the page, so touches never reach the page under it. */
  pageCoveredRef: { current: boolean }
  /** Set when a card covered the page mid-touch; the rest of that touch never reaches the page. */
  gestureCancelledRef: { current: boolean }
  frameGeometry: BrowserFrameGeometry | null
  longPressTimerRef: { current: ReturnType<typeof setTimeout> | null }
  panRef: { current: PanGesture | null }
  pinchRef: { current: PinchGesture | null }
  scrollingRef: { current: boolean }
  startPointRef: { current: { x: number; y: number; t: number } | null }
  setZoom: Dispatch<SetStateAction<BrowserZoomState>>
}

export function useMobileBrowserInteractions(args: MobileBrowserInteractionArgs) {
  const {
    clearLongPressTimer,
    pageCoveredRef,
    gestureCancelledRef,
    frameGeometry,
    longPressTimerRef,
    onToast,
    panRef,
    pinchRef,
    scrollingRef,
    setZoom,
    startPointRef,
    zoomRef
  } = args
  const consumedRef = useRef(false)
  const lastWheelRef = useRef({ dx: 0, dy: 0, at: 0 })
  const wheelGestureIdRef = useRef(0)
  const {
    mapTouchPoint,
    measureSelection,
    pageInput,
    sendDialogCommand,
    sendPointerClick,
    sendWheel
  } = useMobileBrowserCommands(args)
  const selection = useMobileBrowserSelection({ ...args, measureSelection, sendPointerClick })
  const { actions } = selection
  const handleLongPress = useCallback(() => {
    const start = startPointRef.current
    if (!start || longPressTimerRef.current === null) {
      return
    }
    clearLongPressTimer()
    consumedRef.current = true
    const point = mapTouchPoint(start.x, start.y)
    if (point && !actions.begin(point)) {
      void sendPointerClick(point, 'right')
      onToast('Right click')
    }
  }, [actions, clearLongPressTimer, mapTouchPoint, onToast, sendPointerClick])
  const handleResponderGrant = useCallback(
    (event: GestureResponderEvent) => {
      gestureCancelledRef.current = false
      const pinch = createPinchGesture(event, frameGeometry, zoomRef.current)
      if (pinch) {
        actions.dismiss()
        clearLongPressTimer()
        pinchRef.current = pinch
        panRef.current = null
        startPointRef.current = null
        return
      }
      const startPoint = readLocalTouchPoint(event.nativeEvent)
      if (!startPoint) {
        return
      }
      startPointRef.current = { x: startPoint.x, y: startPoint.y, t: Date.now() }
      // Dismissing a range consumes the tap, but a continued hold can select another word.
      consumedRef.current = actions.active()
      if (actions.grab(startPoint)) {
        return
      }
      actions.dismiss()
      scrollingRef.current = false
      wheelGestureIdRef.current += 1
      lastWheelRef.current = { dx: 0, dy: 0, at: 0 }
      panRef.current =
        zoomRef.current.scale > MIN_ZOOM
          ? {
              x: startPoint.x,
              y: startPoint.y,
              offsetX: zoomRef.current.offsetX,
              offsetY: zoomRef.current.offsetY
            }
          : null
      clearLongPressTimer()
      longPressTimerRef.current = setTimeout(handleLongPress, LONG_PRESS_MS)
    },
    [actions, clearLongPressTimer, frameGeometry, handleLongPress]
  )

  const handleResponderMove = useCallback(
    (event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      if (gestureCancelledRef.current) {
        return
      }
      const startedPinch = pinchRef.current
        ? null
        : createPinchGesture(event, frameGeometry, zoomRef.current)
      if (startedPinch) {
        actions.dismiss()
        clearLongPressTimer()
        pinchRef.current = startedPinch
        panRef.current = null
        startPointRef.current = null
      }
      const activePinch = pinchRef.current
      const nextPinch = activePinch ? updatePinchZoom(event, frameGeometry, activePinch) : null
      if (nextPinch) {
        clearLongPressTimer()
        zoomRef.current = nextPinch
        setZoom(nextPinch)
        return
      }
      if (activePinch) {
        pinchRef.current = null
      }
      if (actions.active()) {
        actions.drag(gesture.dx, gesture.dy)
        return
      }
      const moved = Math.hypot(gesture.dx, gesture.dy)
      if (moved > TAP_SLOP) {
        clearLongPressTimer()
      }
      const activePan = panRef.current
      if (activePan && frameGeometry) {
        const currentPoint = readLocalTouchPoint(event.nativeEvent)
        if (!currentPoint) {
          return
        }
        if (!scrollingRef.current && moved <= TAP_SLOP) {
          return
        }
        scrollingRef.current = true
        startPointRef.current = null
        const nextZoom = clampBrowserZoomState(
          {
            scale: zoomRef.current.scale,
            offsetX: activePan.offsetX + currentPoint.x - activePan.x,
            offsetY: activePan.offsetY + currentPoint.y - activePan.y
          },
          frameGeometry,
          MIN_ZOOM,
          MAX_ZOOM
        )
        zoomRef.current = nextZoom
        setZoom(nextZoom)
        return
      }
      if (!scrollingRef.current) {
        if (moved <= SCROLL_START_SLOP) {
          return
        }
        scrollingRef.current = true
        startPointRef.current = null
      }
      const now = Date.now()
      if (now - lastWheelRef.current.at < WHEEL_INTERVAL_MS) {
        return
      }
      const deltaX = gesture.dx - lastWheelRef.current.dx
      const deltaY = gesture.dy - lastWheelRef.current.dy
      if (Math.abs(deltaX) + Math.abs(deltaY) < 8) {
        return
      }
      const currentPoint = readLocalTouchPoint(event.nativeEvent)
      if (!currentPoint) {
        return
      }
      const point = mapTouchPoint(currentPoint.x, currentPoint.y)
      if (!point) {
        return
      }
      lastWheelRef.current = { dx: gesture.dx, dy: gesture.dy, at: now }
      sendWheel(point, deltaX, deltaY, wheelGestureIdRef.current)
    },
    [actions, clearLongPressTimer, frameGeometry, mapTouchPoint, sendWheel]
  )

  const handleResponderRelease = useCallback(
    (event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      clearLongPressTimer()
      pinchRef.current = null
      panRef.current = null
      const start = startPointRef.current
      startPointRef.current = null
      const wasScrolling = scrollingRef.current
      scrollingRef.current = false
      actions.release()
      if (!start || consumedRef.current || wasScrolling) {
        return
      }
      const moved = Math.hypot(gesture.dx, gesture.dy)
      if (moved <= TAP_SLOP && Date.now() - start.t < LONG_PRESS_MS) {
        // Resolve native taps at touch-up; touch-down makes finger drift feel like click lands off target.
        const release = readLocalTouchPoint(event.nativeEvent) ?? start
        const point = mapTouchPoint(release.x, release.y)
        if (point) {
          void sendPointerClick(point, 'left')
        }
      }
    },
    [actions, clearLongPressTimer, mapTouchPoint, sendPointerClick]
  )

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !pageCoveredRef.current,
        onMoveShouldSetPanResponder: () => !pageCoveredRef.current,
        onPanResponderGrant: handleResponderGrant,
        onPanResponderMove: handleResponderMove,
        onPanResponderRelease: handleResponderRelease,
        onPanResponderTerminate: () => {
          actions.dismiss()
          clearLongPressTimer()
          pinchRef.current = null
          panRef.current = null
          scrollingRef.current = false
          startPointRef.current = null
        },
        onPanResponderTerminationRequest: (event) => {
          if (!('type' in event.nativeEvent) || event.nativeEvent.type !== 'contextmenu') {
            return true
          }
          // Android can signal a hold before our timer. Lifting at the vibration must not click.
          handleLongPress()
          return false
        }
      }),
    [
      actions,
      clearLongPressTimer,
      handleLongPress,
      handleResponderGrant,
      handleResponderMove,
      handleResponderRelease
    ]
  )

  return { selection, panResponder, pageInput, sendDialogCommand }
}
