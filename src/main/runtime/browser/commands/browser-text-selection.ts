import {
  MAX_SELECTION_BYTES,
  MAX_SELECTION_RECTS,
  textSelectionReply,
  type TextSelectionRequest,
  type TextSelectionReply
} from '../../../../shared/rpc-contract/browser-text-selection'
import type { BrowserEvalResult } from '../../../../shared/browser/runtime/runtime-browser-contracts'
import { isSameBrowserUrl } from '../../../../shared/browser/client-hosting/browser-expected-url'

/** Measure a detached range so selecting on the phone cannot click a link or change guest focus. */
export function buildTextSelectionExpression(request: TextSelectionRequest): string {
  const { page: _page, worktree: _worktree, ...input } = request
  return String.raw`(() => {
    const q = ${JSON.stringify(input)}
    const miss = {kind:'miss'}, large = {kind:'tooLarge'}
    const documentTime = performance.timeOrigin
    if (location.href !== new URL(q.expectUrl).href || (q.kind !== 'word' && documentTime !== q.documentTime)) return {kind:'stale'}
    const width = visualViewport?.width ?? innerWidth, height = visualViewport?.height ?? innerHeight
    const inside = p => p.x >= 0 && p.y >= 0 && p.x < width && p.y < height
    const allowed = el => {
      if (!el || el.isContentEditable || el.closest('input,textarea,select,button,canvas,iframe,object,embed,script,style,noscript,[hidden], [inert]')) return false
      const style = getComputedStyle(el)
      return style.userSelect !== 'none' && style.webkitTextSecurity === 'none' &&
        el.checkVisibility({opacityProperty:true,visibilityProperty:true})
    }
    const block = node => {
      let el = node.parentElement
      while (el.parentElement && ['inline','contents'].includes(getComputedStyle(el).display)) el = el.parentElement
      return el
    }
    const caret = p => {
      if (!inside(p)) return null
      const el = document.elementFromPoint(p.x,p.y)
      if (!allowed(el)) return null
      const pos = document.caretPositionFromPoint?.(p.x,p.y)
      const fallback = pos ? null : document.caretRangeFromPoint?.(p.x,p.y)
      const node = pos?.offsetNode ?? fallback?.startContainer
      if (node?.nodeType !== Node.TEXT_NODE || node.getRootNode() !== document || !allowed(node.parentElement) || !el.contains(node)) return null
      return {node,offset:pos?.offset ?? fallback.startOffset}
    }
    const range = (a,b) => {
      const r = document.createRange()
      r.setStart(a.node,a.offset)
      r.setEnd(b.node,b.offset)
      return r
    }
    const word = q.kind === 'word'
    let a = caret(word ? q.point : q.fixed), b = word ? a : caret(q.moving)
    if (!a || !b) return miss
    let movingEdge = 'end'
    const limit = ${MAX_SELECTION_BYTES}
    const graphemes = new Intl.Segmenter(undefined,{granularity:'grapheme'})
    if (word) {
      const root = block(a.node)
      const walker = document.createTreeWalker(root,NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
      const pieces = [a.node]
      let offset = a.offset, length = a.node.length
      for (const dir of [-1,1]) {
        walker.currentNode = a.node
        for (let i=0;i<128;i++) {
          const n = dir < 0 ? walker.previousNode() : walker.nextNode()
          if (!n || n.nodeName === 'BR' || n === root) break
          if (n.nodeType !== Node.TEXT_NODE) continue
          if (block(n) !== root || !allowed(n.parentElement) || length + n.length > limit) break
          length += n.length
          if (dir < 0) {pieces.unshift(n); offset += n.length} else pieces.push(n)
          if (/\s/.test(n.data)) break
        }
      }
      const text = pieces.map(n=>n.data).join('')
      const segments = new Intl.Segmenter(undefined,{granularity:'word'}).segment(text)
      const at = (index,end) => {
        for (const node of pieces) {
          if (index < node.length || (end && index === node.length)) return {node,offset:index}
          index -= node.length
        }
      }
      let found = false
      for (const index of [offset,offset-1]) {
        const part = segments.containing(index)
        if (!part?.isWordLike) continue
        a = at(part.index,false)
        b = at(part.index+part.segment.length,true)
        if (Array.from(range(a,b).getClientRects()).some(r=>q.point.x>=r.left && q.point.x<=r.right && q.point.y>=r.top && q.point.y<=r.bottom)) {
          found = true
          break
        }
      }
      if (!found) return miss
    } else {
      const dir = q.kind === 'step' ? q.direction : 0
      if ((dir === -1 && b.offset === 0) || (dir === 1 && b.offset === b.node.length)) {
        const walker = document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
        walker.currentNode = b.node
        const n = dir === -1 ? walker.previousNode() : walker.nextNode()
        if (!n || !allowed(n.parentElement)) return miss
        b = {node:n,offset:dir === -1 ? n.length : 0}
      }
      const part = graphemes.segment(b.node.data).containing(b.offset + (dir === -1 ? -1 : 0))
      if (part) b.offset = part.index + (dir === 1 ? part.segment.length : 0)
      const order = range(a,a).comparePoint(b.node,b.offset)
      if (order === 0) return miss
      if (order < 0) {const tmp = a; a = b; b = tmp; movingEdge = 'start'}
    }
    const rects = []
    let text = '', lastBlock, first, last
    const walker = document.createTreeWalker(document,NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
    walker.currentNode = a.node
    for (let i=0; ;i++) {
      if (i > 2048) return large
      const n = walker.currentNode
      if (n.nodeName === 'BR' && allowed(n)) text += '\n'
      if (n.nodeType === Node.TEXT_NODE && allowed(n.parentElement)) {
        const lo = n === a.node ? a.offset : 0, hi = n === b.node ? b.offset : n.length
        if (hi - lo > limit) return large
        if (hi > lo) {
          const start = {node:n,offset:lo}, end = {node:n,offset:hi}
          const boxes = Array.from(range(start,end).getClientRects()).filter(r=>r.width>0 && r.height>0)
          if (rects.length + boxes.length > ${MAX_SELECTION_RECTS}) return large
          if (boxes.length) {
            const parent = block(n)
            if (lastBlock && lastBlock !== parent && !text.endsWith('\n')) text += '\n'
            lastBlock = parent
            const ws = getComputedStyle(n.parentElement).whiteSpace
            const raw = n.data.slice(lo,hi)
            const chunk = ws === 'pre-line' ? raw.replace(/[ \t]+/g,' ') : ['normal','nowrap'].includes(ws) ? raw.replace(/[ \t\r\n]+/g,' ') : raw
            text += chunk
            if (text.length > limit) return large
            for (const r of boxes) {
              if (r.left < -1 || r.top < -1 || r.right > width+1 || r.bottom > height+1) return miss
              const center = document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)
              if (!center || !n.parentElement.contains(center)) return miss
              rects.push({x:Math.max(0,r.left),y:Math.max(0,r.top),width:r.width,height:r.height})
            }
            first ??= start
            last = end
          }
        }
      }
      if (n === b.node) break
      if (!walker.nextNode()) return miss
    }
    if (!first || !last || !text.trim()) return miss
    if (new TextEncoder().encode(text).length > limit) return large
    const endpoint = (p,box) => {
      const r = range(p,p).getBoundingClientRect()
      const x = Math.abs(r.x-box.x) < Math.abs(r.x-box.x-box.width) ? box.x : box.x+box.width
      return {x:x+(x===box.x?1:-1)*Math.min(0.5,box.width/4),y:box.y+box.height/2}
    }
    return {kind:'hit',text,rects,start:endpoint(first,rects[0]),end:endpoint(last,rects.at(-1)),documentTime,movingEdge}
  })()`
}

/** Page scripts can replace DOM methods, so bound and validate their result. */
export function readTextSelectionResult(value: BrowserEvalResult, url: string): TextSelectionReply {
  if (!isSameBrowserUrl(value.origin, url)) {
    return { kind: 'stale' }
  }
  if (typeof value.result === 'string' && value.result.length <= 128 * 1024) {
    try {
      return textSelectionReply.parse(JSON.parse(value.result))
    } catch {
      // Keep guest text out of validation errors.
    }
  }
  throw new Error('Invalid page selection')
}
