import { describe, expect, it } from 'vitest'
import {
  editorSnippetAppliesTo,
  filterEditorSnippets,
  parseEditorSnippetFile
} from './editor-snippet-file'

const CODE_SNIPPETS = `{
  // Comments and trailing commas are valid in VS Code snippet files.
  "Weekly list": {
    "scope": "markdown, plaintext",
    "prefix": "todo",
    "body": ["## Week $1", "", "- [ ] $0", ""],
    "description": "Checkbox list",
  },
  "Everywhere": { "prefix": ["sig", "signature"], "body": "-- \${1:me}" },
  "No body": { "prefix": "broken" },
  "Not an object": "text",
}`

describe('parseEditorSnippetFile', () => {
  it('reads names, prefixes, joined bodies, descriptions and scopes from a .code-snippets file', () => {
    const parsed = parseEditorSnippetFile(CODE_SNIPPETS, '/home/alice/notes.code-snippets')
    expect(parsed.error).toBeNull()
    expect(parsed.skippedEntries).toBe(2)
    expect(
      parsed.snippets.map(({ name, prefixes, body, description, languageIds }) => ({
        name,
        prefixes,
        body,
        description,
        languageIds
      }))
    ).toEqual([
      {
        name: 'Weekly list',
        prefixes: ['todo'],
        body: '## Week $1\n\n- [ ] $0\n',
        description: 'Checkbox list',
        languageIds: ['markdown', 'plaintext']
      },
      {
        name: 'Everywhere',
        prefixes: ['sig', 'signature'],
        body: '-- ${1:me}',
        description: null,
        languageIds: null
      }
    ])
  })

  it('scopes an unscoped entry in a <language>.json file to that language', () => {
    const parsed = parseEditorSnippetFile(
      '{ "Heading": { "prefix": "h", "body": "# $1" } }',
      'C:\\Users\\alice\\snippets\\Markdown.json'
    )
    expect(parsed.snippets[0].languageIds).toEqual(['markdown'])
  })

  it('reports malformed JSON and a non-object root instead of returning snippets', () => {
    expect(parseEditorSnippetFile('{ "a": ', '/x.code-snippets')).toMatchObject({
      snippets: [],
      error: { kind: 'syntax', offset: expect.any(Number) }
    })
    expect(parseEditorSnippetFile('[]', '/x.code-snippets')).toMatchObject({
      snippets: [],
      error: { kind: 'not-object' }
    })
  })

  it('matches languages case-insensitively and applies unscoped snippets everywhere', () => {
    const [scoped, unscoped] = parseEditorSnippetFile(CODE_SNIPPETS, '/n.code-snippets').snippets
    expect(editorSnippetAppliesTo(scoped, 'Markdown')).toBe(true)
    expect(editorSnippetAppliesTo(scoped, 'typescript')).toBe(false)
    expect(editorSnippetAppliesTo(unscoped, 'typescript')).toBe(true)
  })
})

describe('filterEditorSnippets', () => {
  const snippets = parseEditorSnippetFile(
    `{
      "Todo note": { "prefix": "note", "body": "a" },
      "Empty todolist": { "prefix": "todo", "body": "b" },
      "Daily": { "prefix": "todos-day", "body": "c" },
      "Other": { "prefix": "x", "description": "has a todo inside", "body": "d" }
    }`,
    '/n.code-snippets'
  ).snippets

  it('ranks exact prefix, prefix start, name start, then substring; empty keeps file order', () => {
    expect(filterEditorSnippets(snippets, ' TODO ').map((s) => s.name)).toEqual([
      'Empty todolist',
      'Daily',
      'Todo note',
      'Other'
    ])
    expect(filterEditorSnippets(snippets, 'empty').map((s) => s.name)).toEqual(['Empty todolist'])
    expect(filterEditorSnippets(snippets, '').map((s) => s.name)).toEqual([
      'Todo note',
      'Empty todolist',
      'Daily',
      'Other'
    ])
    expect(filterEditorSnippets(snippets, 'zzz')).toEqual([])
  })
})
