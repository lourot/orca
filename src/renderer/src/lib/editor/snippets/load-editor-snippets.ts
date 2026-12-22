import { userNamedFileAccess } from '@/lib/files/access/local-file-access'
import {
  parseEditorSnippetFile,
  type EditorSnippet,
  type EditorSnippetFileError
} from './editor-snippet-file'

export type EditorSnippetFileProblem =
  | { path: string; kind: 'read-failed'; detail: string }
  | { path: string; kind: 'invalid'; error: EditorSnippetFileError }
  | { path: string; kind: 'not-text' }
  | { path: string; kind: 'skipped-entries'; count: number }

export type LoadedEditorSnippets = {
  snippets: EditorSnippet[]
  problems: EditorSnippetFileProblem[]
}

type FileResult = { snippets: EditorSnippet[]; problem: EditorSnippetFileProblem | null }

/** Normalize the setting: trimmed, non-empty, first occurrence of each path. */
export function normalizeEditorSnippetFilePaths(paths: readonly string[] | undefined): string[] {
  return [...new Set((paths ?? []).map((path) => path.trim()).filter(Boolean))]
}

async function loadSnippetFile(path: string): Promise<FileResult> {
  try {
    // Why user-file access: the user typed these absolute paths into Settings.
    const file = await window.api.fs.readFile({ filePath: path, access: userNamedFileAccess() })
    if (file.isBinary) {
      return { snippets: [], problem: { path, kind: 'not-text' } }
    }
    const parsed = parseEditorSnippetFile(file.content, path)
    if (parsed.error) {
      return { snippets: [], problem: { path, kind: 'invalid', error: parsed.error } }
    }
    const problem: EditorSnippetFileProblem | null =
      parsed.skippedEntries > 0
        ? { path, kind: 'skipped-entries', count: parsed.skippedEntries }
        : null
    return { snippets: parsed.snippets, problem }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { snippets: [], problem: { path, kind: 'read-failed', detail } }
  }
}

/**
 * Read the configured snippet files from this computer on every call, so edits apply
 * without a restart. Snippet files are client-local even when the edited file is remote.
 */
export async function loadEditorSnippets(
  paths: readonly string[] | undefined
): Promise<LoadedEditorSnippets> {
  const results = await Promise.all(normalizeEditorSnippetFilePaths(paths).map(loadSnippetFile))
  return {
    snippets: results.flatMap((result) => result.snippets),
    problems: results.flatMap((result) => (result.problem ? [result.problem] : []))
  }
}
