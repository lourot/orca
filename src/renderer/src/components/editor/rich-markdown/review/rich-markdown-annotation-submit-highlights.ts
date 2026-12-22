import type { MutableRefObject } from 'react'
import { captureReviewNoteExcerpt } from '@/lib/editor/markdown/review-notes/markdown-review-notes'
import type { Editor } from '@tiptap/react'
import type { DiffComment } from '../../../../../../shared/file-review/diff-comment-types'
import { richMarkdownAnnotationHighlightPluginKey } from './rich-markdown-annotation-highlight'
import {
  getRichMarkdownAnnotationHighlightRanges,
  type RichMarkdownAnnotationTarget
} from './rich-markdown-review-annotations'

export function updateRichMarkdownAnnotationHighlightsAfterSubmit({
  annotationPopover,
  comments,
  editor,
  markdownSourceLineOffset
}: {
  annotationPopover: RichMarkdownAnnotationTarget
  comments: DiffComment[]
  editor: Editor | null
  markdownSourceLineOffset: number
}): void {
  if (!editor) {
    return
  }
  const noteRanges = getRichMarkdownAnnotationHighlightRanges(
    editor,
    comments,
    markdownSourceLineOffset
  )
  const hasSubmittedRange = noteRanges.some(
    (range) => range.from <= annotationPopover.from && annotationPopover.to <= range.to
  )
  editor.view.dispatch(
    editor.state.tr.setMeta(richMarkdownAnnotationHighlightPluginKey, {
      activeRange: null,
      noteRanges: hasSubmittedRange
        ? noteRanges
        : [...noteRanges, { from: annotationPopover.from, to: annotationPopover.to }]
    })
  )
}

/** Persist source-space anchors, including the frontmatter offset used by the formatter. */
export function captureRichMarkdownNoteAnchor(
  target: { startLine?: number; lineNumber: number },
  sourceLineOffset: number,
  content: string
) {
  const anchor = {
    startLine: target.startLine === undefined ? undefined : target.startLine + sourceLineOffset,
    lineNumber: target.lineNumber + sourceLineOffset
  }
  return { ...anchor, anchorExcerpt: captureReviewNoteExcerpt(content, anchor) }
}

/** Cancel a pending annotation frame when its target changes. */
export function cancelFrame(ref: MutableRefObject<number | null>): void {
  if (ref.current !== null) {
    window.cancelAnimationFrame(ref.current)
    ref.current = null
  }
}
