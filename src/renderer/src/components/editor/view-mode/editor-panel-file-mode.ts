import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'
import { filePreviewForPath } from '../../../../../shared/file-preview/file-preview-kind'
import { isSvgFilePath } from '../../../../../shared/file-preview/svg-document'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { getEditorToggleModes } from './markdown-preview-controls'

export function isAbsolutePathLike(value: string): boolean {
  return value.startsWith('/') || value.startsWith('\\\\') || /^[A-Za-z]:[\\/]/.test(value)
}

/**
 * Whether the plain Monaco editor offers review notes. Any text language
 * qualifies - notes decorate the model, not rendered markdown - but a notebook's
 * source mode is raw JSON whose line numbers mean nothing to the reader.
 * Binary content never reaches a Monaco surface, so it is not a case here.
 */
export function canAnnotateEditorSurface(
  annotationsEnabled: boolean,
  isNotebook: boolean
): boolean {
  return annotationsEnabled && !isNotebook
}

/**
 * Monaco surface props the fork computes: the review-notes gate (any text file, not a notebook's
 * source) and, for Markdown only, its documents and doc-link opener.
 */
export function surfaceProps<D, L>(
  isMarkdown: boolean,
  isNotebook: boolean,
  annotationsEnabled: boolean,
  docs: { markdownDocuments: D; onOpenDocLink: L }
): { annotationsEnabled: boolean; markdownDocuments: D | undefined; onOpenDocLink: L | undefined } {
  return {
    annotationsEnabled: canAnnotateEditorSurface(annotationsEnabled, isNotebook),
    markdownDocuments: isMarkdown ? docs.markdownDocuments : undefined,
    onOpenDocLink: isMarkdown ? docs.onOpenDocLink : undefined
  }
}

export function canUseChangesModeForFile(file: OpenFile): boolean {
  return (
    file.mode === 'edit' &&
    !file.isUntitled &&
    file.relativePath !== file.filePath &&
    !isAbsolutePathLike(file.relativePath)
  )
}

// Store-only Changes gate shared by the toolbar and shortcut; loaded-binary checks stay with panel content.
export function canToggleChangesModeForFile(file: OpenFile): boolean {
  if (!canUseChangesModeForFile(file) || file.csvPreviewOnly) {
    return false
  }
  // Why: PDFs, media and raster images load as binary, where the toolbar hides Changes; SVG loads as markup.
  if (filePreviewForPath(file.filePath) !== null && !isSvgFilePath(file.filePath)) {
    return false
  }
  // Why: matches the render model's viewerLanguage — read-only tabs render as plaintext.
  const language = file.readOnly ? 'plaintext' : detectLanguage(file.filePath)
  return getEditorToggleModes({ language, mode: file.mode, diffSource: file.diffSource }).includes(
    'changes'
  )
}
