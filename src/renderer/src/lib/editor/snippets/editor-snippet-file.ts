import { parse as parseJsonc, printParseErrorCode, type ParseError } from 'jsonc-parser'

export type EditorSnippet = {
  id: string
  name: string
  prefixes: string[]
  /** VS Code snippet syntax: tab stops, placeholders, choices and variables. */
  body: string
  description: string | null
  /** Monaco language ids the snippet applies to; null applies to every language. */
  languageIds: string[] | null
  sourcePath: string
}

export type EditorSnippetFileParse = {
  snippets: EditorSnippet[]
  /** Entries without a usable `body`; they are skipped rather than failing the file. */
  skippedEntries: number
  error: EditorSnippetFileError | null
}

export type EditorSnippetFileError =
  | { kind: 'syntax'; code: string; offset: number }
  | { kind: 'not-object' }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function readBody(value: unknown): string | null {
  if (typeof value === 'string') {
    return value
  }
  return isStringArray(value) ? value.join('\n') : null
}

function readPrefixes(value: unknown): string[] {
  const prefixes = typeof value === 'string' ? [value] : isStringArray(value) ? value : []
  return prefixes.map((prefix) => prefix.trim()).filter(Boolean)
}

/** VS Code's `<language>.json` user snippet files are scoped by their name; `.code-snippets` apply everywhere. */
function fileLanguageId(sourcePath: string): string | null {
  const match = /([^/\\]+)\.json$/i.exec(sourcePath)
  return match ? match[1].toLowerCase() : null
}

function readLanguageIds(scope: unknown, sourcePath: string): string[] | null {
  if (typeof scope === 'string') {
    const ids = scope
      .split(',')
      .map((id) => id.trim().toLowerCase())
      .filter(Boolean)
    if (ids.length > 0) {
      return ids
    }
  }
  const fromFile = fileLanguageId(sourcePath)
  return fromFile ? [fromFile] : null
}

/** Parse a VS Code snippet file (JSON with comments) into the subset Orca inserts. */
export function parseEditorSnippetFile(text: string, sourcePath: string): EditorSnippetFileParse {
  const errors: ParseError[] = []
  const root: unknown = parseJsonc(text, errors, { allowTrailingComma: true })
  if (errors.length > 0) {
    const first = errors[0]
    return {
      snippets: [],
      skippedEntries: 0,
      error: { kind: 'syntax', code: printParseErrorCode(first.error), offset: first.offset }
    }
  }
  if (!isRecord(root)) {
    return { snippets: [], skippedEntries: 0, error: { kind: 'not-object' } }
  }
  const snippets: EditorSnippet[] = []
  let skippedEntries = 0
  for (const [name, entry] of Object.entries(root)) {
    const body = isRecord(entry) ? readBody(entry.body) : null
    if (!isRecord(entry) || body === null) {
      skippedEntries += 1
      continue
    }
    snippets.push({
      id: `${sourcePath}#${snippets.length}`,
      name,
      prefixes: readPrefixes(entry.prefix),
      body,
      description: typeof entry.description === 'string' ? entry.description : null,
      languageIds: readLanguageIds(entry.scope, sourcePath),
      sourcePath
    })
  }
  return { snippets, skippedEntries, error: null }
}

export function editorSnippetAppliesTo(snippet: EditorSnippet, languageId: string): boolean {
  return snippet.languageIds === null || snippet.languageIds.includes(languageId.toLowerCase())
}

/**
 * Rank snippets for a picker query: exact prefix, prefix start, name start, then any substring.
 * An empty query keeps file order.
 */
export function filterEditorSnippets(
  snippets: readonly EditorSnippet[],
  query: string
): EditorSnippet[] {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return [...snippets]
  }
  const rank = (snippet: EditorSnippet): number => {
    const prefixes = snippet.prefixes.map((prefix) => prefix.toLowerCase())
    const name = snippet.name.toLowerCase()
    if (prefixes.includes(needle)) {
      return 0
    }
    if (prefixes.some((prefix) => prefix.startsWith(needle))) {
      return 1
    }
    if (name.startsWith(needle)) {
      return 2
    }
    const haystack = [name, ...prefixes, snippet.description?.toLowerCase() ?? '']
    return haystack.some((text) => text.includes(needle)) ? 3 : -1
  }
  return snippets
    .map((snippet, index) => ({ snippet, index, rank: rank(snippet) }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.snippet)
}
