import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type {
  TextSelectionHit,
  TextSelectionRequest,
  TextSelectionReply
} from '../../../../src/shared/rpc-contract/browser-text-selection'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useClipboardWriter } from '../../platform/clipboard/clipboard'
import {
  mapBrowserPointToScreen,
  type BrowserFrameGeometry,
  type BrowserPoint,
  type BrowserZoomState
} from './browser-touch-geometry'
import type { BrowserPageParams } from './use-mobile-browser-request'

type Edge = 'start' | 'end'
type Args = {
  selectionStream: { current: { supported: boolean; shown: boolean } }
  dismissRef: { current: () => void }
  frameGeometry: BrowserFrameGeometry | null
  zoomRef: { current: BrowserZoomState }
  pageParams: () => BrowserPageParams | null
  expectUrl: string
  measureSelection: (request: TextSelectionRequest) => Promise<TextSelectionReply | null>
  sendPointerClick: (point: BrowserPoint, button: 'right') => Promise<unknown>
  onToast: (message: string) => void
}

type Session = {
  target: BrowserPageParams & { expectUrl: string }
  origin: BrowserPoint
  hit?: TextSelectionHit
  drag?: { fixed: BrowserPoint; from: BrowserPoint; edge: Edge }
  preview?: { edge: Edge; point: BrowserPoint }
  pending?: BrowserPoint
  held: boolean
  busy: boolean
  copying: boolean
}
type Display = {
  hit: TextSelectionHit
  adjusting: boolean
  copying: boolean
  preview?: Session['preview']
}

/** The viewport owns touch events, including overlapping handle targets on tiny words. */
export function selectionHandle(
  hit: TextSelectionHit,
  edge: Edge,
  g: BrowserFrameGeometry,
  zoom: BrowserZoomState
) {
  const box = edge === 'start' ? hit.rects[0] : hit.rects.at(-1)
  const caret = mapBrowserPointToScreen(hit[edge], g, zoom)
  const half = ((box?.height ?? 0) * g.scale * g.pageScale * zoom.scale) / 2
  return {
    x: Math.max(7, Math.min(g.viewportWidth - 7, caret.x)),
    y: Math.max(
      7,
      Math.min(g.viewportHeight - 7, caret.y + (edge === 'start' ? -1 : 1) * (half + 6))
    ),
    caret
  }
}

export function useMobileBrowserSelection(args: Args) {
  const t = useMobileTranslation()
  const clipboard = useClipboardWriter()
  const [display, setDisplay] = useState<Display | null>(null)
  const latest = useRef(args)
  useLayoutEffect(() => {
    latest.current = args
  })
  const actions = useMemo(() => {
    let current: Session | null = null
    function dismiss() {
      if (!current) {
        return
      }
      current = null
      setDisplay(null)
    }
    function paint(s: Session) {
      if (s.hit && current === s) {
        setDisplay({
          hit: s.hit,
          adjusting: s.busy || s.held,
          copying: s.copying,
          preview: s.preview
        })
      }
    }
    function rightClick() {
      if (!current || current.copying) {
        return
      }
      const { origin } = current
      dismiss()
      void latest.current.sendPointerClick(origin, 'right')
    }
    async function measure(s: Session, query: TextSelectionRequest) {
      s.busy = true
      paint(s)
      try {
        const reply = await latest.current.measureSelection(query)
        if (current !== s) {
          return
        }
        if (!reply || reply.kind === 'stale') {
          dismiss()
          return
        }
        if (reply.kind === 'hit') {
          if (!s.pending || !s.hit) {
            s.hit = reply
            if (s.drag) {
              s.drag.edge = reply.movingEdge
            }
          }
        } else if (reply.kind === 'tooLarge') {
          latest.current.onToast(t('browser.selection.tooLarge', 'Select less text.'))
        } else if (!s.hit && !s.pending) {
          rightClick()
          return
        }
        if (!s.hit) {
          dismiss()
          return
        }
        s.busy = false
        if (s.pending) {
          const point = s.pending
          s.pending = undefined
          move(point)
        } else {
          s.preview = undefined
          paint(s)
        }
      } catch (error) {
        if (current !== s) {
          return
        }
        dismiss()
        if (
          error instanceof Error &&
          /unknown.method|method.not.found|unsupported.method/i.test(error.message)
        ) {
          latest.current.selectionStream.current.supported = false
          latest.current.onToast(
            t('browser.selection.unsupported', 'Selection unavailable. Hold again to right-click.')
          )
        } else {
          latest.current.onToast(t('browser.selection.failed', 'Could not select text. Try again.'))
        }
      }
    }
    function begin(origin: BrowserPoint) {
      const { pageParams, expectUrl, selectionStream } = latest.current
      const base = pageParams()
      if (!selectionStream.current.supported || !selectionStream.current.shown || !base) {
        return false
      }
      current = { target: { ...base, expectUrl }, origin, held: true, busy: false, copying: false }
      void measure(current, { ...current.target, kind: 'word', point: origin })
      return true
    }
    function grab(point: BrowserPoint) {
      const s = current
      const g = latest.current.frameGeometry
      if (!s?.hit || !g || s.busy || s.copying) {
        return false
      }
      const distance = (edge: Edge) => {
        const knob = selectionHandle(hit, edge, g, latest.current.zoomRef.current)
        return Math.hypot(point.x - knob.x, point.y - knob.y)
      }
      const hit = s.hit
      const start = distance('start')
      const end = distance('end')
      if (Math.min(start, end) > 24) {
        return false
      }
      s.drag =
        start < end
          ? { fixed: hit.end, from: hit.start, edge: 'start' }
          : { fixed: hit.start, from: hit.end, edge: 'end' }
      s.held = true
      paint(s)
      return true
    }
    function move(point: BrowserPoint) {
      const s = current
      if (!s) {
        return
      }
      if (s.busy) {
        s.pending = point
        paint(s)
        return
      }
      if (!s.hit) {
        return
      }
      if (!s.drag) {
        const before =
          point.y < s.hit.start.y - s.hit.rects[0].height / 2 ||
          (Math.abs(point.y - s.hit.start.y) <= s.hit.rects[0].height / 2 && point.x < s.origin.x)
        s.drag = {
          fixed: before ? s.hit.end : s.hit.start,
          from: s.origin,
          edge: before ? 'start' : 'end'
        }
      }
      void measure(s, {
        ...s.target,
        kind: 'range',
        documentTime: s.hit.documentTime,
        fixed: s.drag.fixed,
        moving: point
      })
    }
    function drag(dx: number, dy: number) {
      const s = current
      const g = latest.current.frameGeometry
      if (!s?.held || !g || (!s.drag && Math.hypot(dx, dy) < 5)) {
        return
      }
      const scale = g.scale * g.pageScale * latest.current.zoomRef.current.scale
      const from = s.drag?.from ?? s.origin
      const point = { x: Math.max(0, from.x + dx / scale), y: Math.max(0, from.y + dy / scale) }
      if (s.hit && s.drag) {
        s.preview = { edge: s.drag.edge, point }
      }
      move(point)
    }
    function release() {
      if (!current) {
        return
      }
      current.held = false
      paint(current)
    }
    function step(edge: Edge, direction: -1 | 1) {
      const s = current
      if (!s?.hit || s.busy || s.copying) {
        return
      }
      void measure(s, {
        ...s.target,
        kind: 'step',
        fixed: edge === 'start' ? s.hit.end : s.hit.start,
        moving: s.hit[edge],
        documentTime: s.hit.documentTime,
        direction
      })
    }
    async function copy() {
      const s = current
      if (!s?.hit || s.busy || s.held || s.copying) {
        return
      }
      s.copying = true
      paint(s)
      try {
        await clipboard.writeText(s.hit.text)
        if (current !== s) {
          return
        }
        dismiss()
        latest.current.onToast(t('common.copied', 'Copied'))
      } catch {
        if (current !== s) {
          return
        }
        s.copying = false
        paint(s)
        latest.current.onToast(t('browser.selection.copyFailed', 'Could not copy. Try again.'))
      }
    }
    return {
      begin,
      grab,
      drag,
      release,
      dismiss,
      rightClick,
      copy,
      step,
      active: () => current !== null
    }
  }, [clipboard, t])
  const dismissRef = args.dismissRef
  useLayoutEffect(() => {
    dismissRef.current = actions.dismiss
    return actions.dismiss
  }, [actions, dismissRef])
  return { display, actions }
}
export type BrowserSelection = ReturnType<typeof useMobileBrowserSelection>
