import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'

type Cursor = { source: string; pos: number }
export type SnippetVariables = Readonly<Record<string, string | undefined>>

const NAME_START = /[_a-zA-Z]/
const NAME_CHAR = /[_a-zA-Z0-9]/
const DIGIT = /[0-9]/

function readWhile(cursor: Cursor, pattern: RegExp): string {
  const start = cursor.pos
  while (cursor.pos < cursor.source.length && pattern.test(cursor.source[cursor.pos])) {
    cursor.pos += 1
  }
  return cursor.source.slice(start, cursor.pos)
}

/** Skip a `/regex/format/options}` transform; Orca inserts the untransformed value. */
function skipTransform(cursor: Cursor): boolean {
  while (cursor.pos < cursor.source.length) {
    const char = cursor.source[cursor.pos]
    cursor.pos += char === '\\' ? 2 : 1
    if (char === '}') {
      return true
    }
  }
  return false
}

function readChoice(cursor: Cursor): string | null {
  const choices: string[] = ['']
  while (cursor.pos < cursor.source.length) {
    const char = cursor.source[cursor.pos]
    const next = cursor.source[cursor.pos + 1]
    if (char === '\\' && next !== undefined && '$}\\,|'.includes(next)) {
      choices[choices.length - 1] += next
      cursor.pos += 2
    } else if (char === ',') {
      choices.push('')
      cursor.pos += 1
    } else if (char === '|' && next === '}') {
      cursor.pos += 2
      return choices[0]
    } else {
      choices[choices.length - 1] += char
      cursor.pos += 1
    }
  }
  return null
}

/** Returns null when the `${` construct is malformed so the caller can emit it literally. */
function readBraced(cursor: Cursor, variables: SnippetVariables): string | null {
  const index = readWhile(cursor, DIGIT)
  const name = index ? '' : readWhile(cursor, NAME_CHAR)
  if (!index && !NAME_START.test(name[0] ?? '')) {
    return null
  }
  const value: string | undefined = index ? undefined : variables[name]
  const char = cursor.source[cursor.pos]
  cursor.pos += 1
  if (char === '}') {
    return value ?? ''
  }
  if (char === ':') {
    const fallback = readSequence(cursor, variables, true)
    if (cursor.source[cursor.pos] !== '}') {
      return null
    }
    cursor.pos += 1
    return value ?? fallback
  }
  if (char === '|' && index) {
    return readChoice(cursor)
  }
  if (char === '/') {
    return skipTransform(cursor) ? (value ?? '') : null
  }
  return null
}

function readDollar(cursor: Cursor, variables: SnippetVariables): string {
  const start = cursor.pos
  cursor.pos += 1
  if (DIGIT.test(cursor.source[cursor.pos] ?? '')) {
    readWhile(cursor, DIGIT)
    return ''
  }
  if (NAME_START.test(cursor.source[cursor.pos] ?? '')) {
    return variables[readWhile(cursor, NAME_CHAR)] ?? ''
  }
  if (cursor.source[cursor.pos] === '{') {
    cursor.pos += 1
    const resolved = readBraced(cursor, variables)
    if (resolved !== null) {
      return resolved
    }
  }
  cursor.pos = start + 1
  return '$'
}

function readSequence(cursor: Cursor, variables: SnippetVariables, nested: boolean): string {
  let text = ''
  while (cursor.pos < cursor.source.length) {
    const char = cursor.source[cursor.pos]
    const next = cursor.source[cursor.pos + 1]
    if (char === '\\' && next !== undefined && '$}\\'.includes(next)) {
      text += next
      cursor.pos += 2
    } else if (nested && char === '}') {
      return text
    } else if (char === '$') {
      text += readDollar(cursor, variables)
    } else {
      text += char
      cursor.pos += 1
    }
  }
  return text
}

/**
 * Resolve VS Code snippet syntax to plain text for editors without snippet sessions.
 * Tab stops become empty, placeholders their default text, choices their first option,
 * variables their value (else their default, else empty); malformed syntax stays literal.
 */
export function resolveEditorSnippetText(body: string, variables: SnippetVariables): string {
  return readSequence({ source: body, pos: 0 }, variables, false)
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0')
}

/** The VS Code variables a non-Monaco editor can answer from the file path, selection and clock. */
export function editorSnippetVariables(args: {
  filePath: string
  selectedText: string
  now: Date
  locale?: string
}): Record<string, string> {
  const { filePath, selectedText, now, locale } = args
  const separator = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  const fileName = filePath.slice(separator + 1)
  const dot = fileName.lastIndexOf('.')
  const dayName = (style: 'long' | 'short'): string =>
    now.toLocaleDateString(locale, { weekday: style })
  const monthName = (style: 'long' | 'short'): string =>
    now.toLocaleDateString(locale, { month: style })
  return {
    TM_FILENAME: fileName,
    TM_FILENAME_BASE: dot > 0 ? fileName.slice(0, dot) : fileName,
    TM_FILEPATH: filePath,
    TM_DIRECTORY: separator >= 0 ? filePath.slice(0, separator) : '',
    TM_SELECTED_TEXT: selectedText,
    CURRENT_YEAR: String(now.getFullYear()),
    CURRENT_YEAR_SHORT: String(now.getFullYear()).slice(-2),
    CURRENT_MONTH: pad(now.getMonth() + 1),
    CURRENT_MONTH_NAME: monthName('long'),
    CURRENT_MONTH_NAME_SHORT: monthName('short'),
    CURRENT_DATE: pad(now.getDate()),
    CURRENT_DAY_NAME: dayName('long'),
    CURRENT_DAY_NAME_SHORT: dayName('short'),
    CURRENT_HOUR: pad(now.getHours()),
    CURRENT_MINUTE: pad(now.getMinutes()),
    CURRENT_SECOND: pad(now.getSeconds()),
    CURRENT_SECONDS_UNIX: String(Math.floor(now.getTime() / 1000)),
    UUID: createNonSecureContextUuid()
  }
}
