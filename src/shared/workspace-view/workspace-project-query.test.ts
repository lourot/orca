import { describe, expect, it } from 'vitest'
import {
  buildWorkspaceProjectQueryPredicate,
  getProjectHeaderLabelsByRepoId,
  joinWorkspaceProjectQuery,
  splitWorkspaceProjectQuery
} from './workspace-project-query'

function keeps(
  query: string,
  label: string | null,
  tags?: string[],
  title: string | null = null
): boolean {
  const predicate = buildWorkspaceProjectQueryPredicate(query)
  return predicate === null || predicate(label, tags, title)
}

describe('workspace project query', () => {
  it.each([
    ['a substring spanning the slash matches the header', 'der1/f', 'folder1/folder2', [], true],
    ['matching ignores case', 'ACME/O', 'acme/orca', [], true],
    ['a typed backslash matches like a slash', 'acme\\or', 'acme/orca', [], true],
    [
      'a tag substring keeps a row in a project that does not match',
      'bill',
      'acme/orca',
      ['Billing'],
      true
    ],
    ['a row matching neither header nor tag is dropped', 'zeta', 'acme/orca', ['billing'], false],
    ['a row without a header can still match by tag', 'wip', null, ['wip'], true],
    ['a row without a header or tags is dropped', 'wip', null, undefined, false],
    ['surrounding spaces are ignored', '  orca ', 'acme/orca', [], true],
    ['a blank query keeps everything', '   ', 'acme/orca', [], true],
    [
      'a query typed without spaces matches a spaced tag',
      'aisetup',
      'acme/orca',
      ['AI setup'],
      true
    ],
    ['a spaced query matches an unspaced tag', 'ai setup', 'acme/orca', ['aisetup'], true]
  ])('%s', (_name, query, label, tags, expected) => {
    expect(keeps(query, label, tags)).toBe(expected)
  })

  it('keeps a row whose title alone matches, and drops one matching nothing', () => {
    expect(keeps('mike', 'acme/orca', [], 'Call with Mike')).toBe(true)
    expect(keeps('mike', 'acme/orca', [], 'Call with Bob')).toBe(false)
  })

  it('keeps a row matching either newline-separated alternative', () => {
    expect(keeps('aisetup\nautomation', 'acme/orca', ['AI setup'], 'Fix login')).toBe(true)
    expect(keeps('aisetup\nautomation', 'acme/orca', [], 'Nightly automation')).toBe(true)
    expect(keeps('aisetup\nautomation', 'acme/orca', ['billing'], 'Fix login')).toBe(false)
  })

  it('filters by the second alternative alone when the first is empty', () => {
    expect(keeps('\nauto', 'acme/orca', [], 'Nightly automation')).toBe(true)
    expect(keeps('\nauto', 'acme/orca', [], 'Fix login')).toBe(false)
  })

  it('filters nothing when every alternative is blank', () => {
    expect(buildWorkspaceProjectQueryPredicate(' \n ')).toBeNull()
  })

  it.each([
    ['one field', 'ai', '', 'ai'],
    ['both fields', 'ai', 'auto', 'ai\nauto'],
    ['an empty first keeps the second in place', '', 'auto', '\nauto'],
    ['both empty', '', '', '']
  ])('stores the two fields: %s', (_name, first, second, stored) => {
    expect(joinWorkspaceProjectQuery(first, second)).toBe(stored)
    expect(splitWorkspaceProjectQuery(stored)).toEqual([first, second])
  })

  it('ignores a query over the byte bound instead of hiding every row', () => {
    expect(buildWorkspaceProjectQueryPredicate('x'.repeat(5000))).toBeNull()
  })

  it('labels each project as its header does: parent-qualified, deeper on collisions', () => {
    const labels = getProjectHeaderLabelsByRepoId([
      { id: 'a', path: '/home/alice/acme/orca', displayName: 'orca' },
      { id: 'b', path: 'C:\\work\\zeta\\docs', displayName: 'Docs site' },
      { id: 'c', path: '/home/alice/one/same/app', displayName: 'app' },
      { id: 'd', path: '/home/alice/two/same/app', displayName: 'app' }
    ])
    expect(Object.fromEntries(labels)).toEqual({
      a: 'acme/orca',
      b: 'zeta/Docs site',
      c: 'one/same/app',
      d: 'two/same/app'
    })
  })
})
