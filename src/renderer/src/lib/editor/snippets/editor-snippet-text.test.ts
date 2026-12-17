import { describe, expect, it } from 'vitest'
import { editorSnippetVariables, resolveEditorSnippetText } from './editor-snippet-text'

const VARIABLES = { TM_FILENAME: 'notes.md', EMPTY: '' }

describe('resolveEditorSnippetText', () => {
  it.each([
    ['- [ ] $1\n- [ ] $0', '- [ ] \n- [ ] '],
    ['${1:first} and ${2:outer ${3:inner}}', 'first and outer inner'],
    ['${1|one,two|}', 'one'],
    ['${1|a\\,b,c|}', 'a,b'],
    ['$TM_FILENAME / ${TM_FILENAME}', 'notes.md / notes.md'],
    ['${MISSING:fallback} ${EMPTY:fallback} $MISSING.', 'fallback  .'],
    ['${TM_FILENAME/(.*)/$1/}', 'notes.md'],
    ['cost \\$5 \\} \\\\ ${1:a\\}b}', 'cost $5 } \\ a}b'],
    ['$ ${ ${1:open', '$ ${ ${1:open'],
    ['${}', '${}']
  ])('resolves %j to %j', (body, expected) => {
    expect(resolveEditorSnippetText(body, VARIABLES)).toBe(expected)
  })
})

describe('editorSnippetVariables', () => {
  it('derives file, selection and zero-padded clock values', () => {
    const variables = editorSnippetVariables({
      filePath: 'C:\\notes\\week.plan.md',
      selectedText: 'picked',
      now: new Date(2026, 0, 5, 7, 8, 9)
    })
    expect(variables).toMatchObject({
      TM_FILENAME: 'week.plan.md',
      TM_FILENAME_BASE: 'week.plan',
      TM_DIRECTORY: 'C:\\notes',
      TM_SELECTED_TEXT: 'picked',
      CURRENT_YEAR: '2026',
      CURRENT_YEAR_SHORT: '26',
      CURRENT_MONTH: '01',
      CURRENT_DATE: '05',
      CURRENT_HOUR: '07',
      CURRENT_MINUTE: '08',
      CURRENT_SECOND: '09'
    })
  })
})
