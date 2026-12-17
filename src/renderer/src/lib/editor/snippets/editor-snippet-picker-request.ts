import type { EditorSnippet } from './editor-snippet-file'

export type EditorSnippetPickerRequest = {
  /** Monaco language id of the target editor; rich Markdown passes `markdown`. */
  languageId: string
  /** Called once after the picker has closed and released focus; null means cancelled. */
  resolve: (snippet: EditorSnippet | null) => void
}

type EditorSnippetPickerListener = (request: EditorSnippetPickerRequest) => void

let listener: EditorSnippetPickerListener | null = null

export function subscribeEditorSnippetPicker(next: EditorSnippetPickerListener): () => void {
  listener = next
  return () => {
    if (listener === next) {
      listener = null
    }
  }
}

/** Returns false when no picker is mounted, so the caller leaves the chord unclaimed. */
export function requestEditorSnippet(
  languageId: string,
  onPicked: (snippet: EditorSnippet) => void,
  onCancelled: () => void
): boolean {
  if (!listener) {
    return false
  }
  let settled = false
  listener({
    languageId,
    resolve: (snippet) => {
      if (settled) {
        return
      }
      settled = true
      if (snippet) {
        onPicked(snippet)
      } else {
        onCancelled()
      }
    }
  })
  return true
}
