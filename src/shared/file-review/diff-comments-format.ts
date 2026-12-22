import { isGeneralNote, type DiffComment, type ReviewNote } from './diff-comment-types'
import { formatDiffComparisonRange } from '../diff-comparison'

/** Emitted once per prompt, and only when some note carries a reviewed comparison. */
export const DIFF_COMMENTS_LINE_NUMBER_NOTE =
  'Note: line numbers refer to the post-change side of each diff.'

// Keep the pasted review-note contract deterministic and quote-safe across clients/agents.
function escapeNoteBody(body: string): string {
  return body
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
}

export function formatDiffComment(c: DiffComment): string {
  const escaped = escapeNoteBody(c.body)
  const locationLabel =
    c.lineNumber === 0
      ? 'Scope: file'
      : c.startLine !== undefined && c.startLine !== c.lineNumber
        ? `Lines: ${c.startLine}-${c.lineNumber}`
        : `Line: ${c.lineNumber}`
  const lines = [`File: ${c.filePath}`]
  if (c.source === 'markdown' || c.source === 'file') {
    lines.push(`Source: ${c.source}`)
  }
  if (c.reviewedComparison) {
    lines.push(`Range: ${formatDiffComparisonRange(c.reviewedComparison)}`)
  }
  lines.push(locationLabel)
  if (c.anchorExcerpt) {
    lines.push(`Excerpt:\n${c.anchorExcerpt}`)
  }
  const selected = formatSelectedTextField(c.selectedText, c.anchorExcerpt)
  if (selected) {
    lines.push(selected)
  }
  lines.push(`User comment: "${escaped}"`)
  return lines.join('\n')
}

// Why: a rich-markdown selection can span a whole document, and the prompt is pasted into a terminal.
const MAX_SELECTED_TEXT_CHARACTERS = 2000

/**
 * The `Selected:` field naming the exact text a note was left on, beside its whole-line `Excerpt:`.
 * Null when there is no selection, or when it is the whole excerpt and would only repeat it.
 */
export function formatSelectedTextField(
  selectedText: string | undefined,
  quotedExcerpt: string | undefined
): string | null {
  const selected = selectedText?.trim()
  if (!selected) {
    return null
  }
  if (selected.length > MAX_SELECTED_TEXT_CHARACTERS) {
    return `Selected:\n${quoteMarkdownNoteExcerpt(`${selected.slice(0, MAX_SELECTED_TEXT_CHARACTERS)}...`)}`
  }
  if (
    quotedExcerpt !== undefined &&
    collapseWhitespace(quotedExcerpt.replace(/^> ?/gm, '')) === collapseWhitespace(selected)
  ) {
    return null
  }
  return `Selected:\n${quoteMarkdownNoteExcerpt(selected)}`
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function quoteMarkdownNoteExcerpt(text: string): string {
  return `> ${text.replace(/\r\n|\r|\n/g, '\n> ')}`
}

export function formatDiffComments(comments: readonly DiffComment[]): string {
  const body = comments.map(formatDiffComment).join('\n\n')
  // Why: legacy and mobile notes carry no comparison; keep their prompt byte-identical.
  return comments.some((c) => c.reviewedComparison)
    ? `${DIFF_COMMENTS_LINE_NUMBER_NOTE}\n\n${body}`
    : body
}

/** One note of either kind; a general note has no file, so it states its scope instead. */
export function formatReviewNote(note: ReviewNote): string {
  return isGeneralNote(note)
    ? `Scope: workspace\nUser comment: "${escapeNoteBody(note.body)}"`
    : formatDiffComment(note)
}

/**
 * The Send notes prompt for notes of both kinds: general notes before file notes. With no general
 * notes it is byte-identical to `formatDiffComments`.
 */
export function formatReviewNotes(notes: readonly ReviewNote[]): string {
  const general = notes.filter(isGeneralNote)
  const fileNotes = notes.filter((note): note is DiffComment => !isGeneralNote(note))
  const header = fileNotes.some((c) => c.reviewedComparison) ? [DIFF_COMMENTS_LINE_NUMBER_NOTE] : []
  return [...header, ...general.map(formatReviewNote), ...fileNotes.map(formatDiffComment)].join(
    '\n\n'
  )
}
