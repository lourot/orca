import { describe, expect, it } from 'vitest'
import {
  buildWorkspaceTagFilterPredicate,
  collectWorkspaceTagFilterLabels,
  cycleWorkspaceTagFilterState,
  deriveWorkspaceFolderLabel,
  getWorkspaceFilterLabels,
  revealWorkspaceTagFilter
} from './workspace-tag-filter'

function keeps(entries: string[], tags: string[] | undefined, derived: string | null): boolean {
  const predicate = buildWorkspaceTagFilterPredicate(entries)
  return (
    predicate === null ||
    predicate(
      getWorkspaceFilterLabels({ tags: tags ?? [], derivedLabels: derived ? [derived] : [] })
    )
  )
}

describe('workspace tag filter', () => {
  it.each([
    ['/home/alice/acme/orca', 'acme'],
    ['/home/alice/acme/orca/', 'acme'],
    ['C:\\Users\\alice\\acme\\orca', 'acme'],
    ['C:\\orca', null],
    ['/orca', null],
    ['orca', null],
    ['', null],
    [undefined, null]
  ])('derives the folder label of %j as %j', (path, expected) => {
    expect(deriveWorkspaceFolderLabel(path)).toBe(expected)
  })

  it.each([
    ['no entries keep everything', [], ['api'], 'acme', true],
    ['a shown tag keeps a row carrying it', ['+api'], ['API'], 'acme', true],
    ['a shown tag drops a row without it', ['+api'], ['web'], 'acme', false],
    ['a shown derived label keeps an untagged row in that folder', ['+acme'], [], 'acme', true],
    ['a hidden derived label drops a tagged row in that folder', ['-acme'], ['api'], 'acme', false],
    ['hide wins over show on the same row', ['+acme', '-wip'], ['wip'], 'acme', false],
    [
      'show and hide keep a row matching only the shown one',
      ['+acme', '-wip'],
      ['api'],
      'acme',
      true
    ],
    ['shown No tag keeps an untagged row', ['+'], undefined, 'acme', true],
    ['shown No tag drops a tagged row', ['+'], ['api'], 'acme', false],
    ['hidden No tag drops an untagged row despite its derived label', ['-'], [], 'acme', false],
    ['hidden No tag keeps a tagged row', ['-'], ['api'], null, true],
    [
      'hide wins when hand-edited entries name a label both ways',
      ['+api', '-api'],
      ['api'],
      null,
      false
    ]
  ])('%s', (_name, entries, tags, derived, expected) => {
    expect(keeps(entries, tags, derived)).toBe(expected)
  })

  it('cycles a label through shown, hidden and no filter, keeping other entries', () => {
    const shown = cycleWorkspaceTagFilterState(['-wip'], 'Api')
    expect(shown).toEqual(['-wip', '+Api'])
    const hidden = cycleWorkspaceTagFilterState(shown, 'api')
    expect(hidden).toEqual(['-wip', '-api'])
    expect(cycleWorkspaceTagFilterState(hidden, 'API')).toEqual(['-wip'])
  })

  it('reveals a row by dropping its hidden labels, then showing its first label if needed', () => {
    expect(revealWorkspaceTagFilter(['-api', '-web'], ['api', 'acme'])).toEqual(['-web'])
    expect(revealWorkspaceTagFilter(['+web'], ['api', 'acme'])).toEqual(['+web', '+api'])
    expect(revealWorkspaceTagFilter(['+acme', '-api'], ['api', 'acme'])).toEqual(['+acme'])
    expect(revealWorkspaceTagFilter(['+'], ['acme', ''])).toEqual(['+'])
  })

  it('lists manual and derived labels once each, sorted, and keeps labels only the filter names', () => {
    expect(
      collectWorkspaceTagFilterLabels({
        tagLists: [['Acme', 'web'], undefined, ['web']],
        projectPaths: ['/home/alice/acme/orca', '/home/alice/zeta/docs', '/root-level'],
        entries: ['-gone', '+']
      })
    ).toEqual([
      { label: 'Acme', manual: true, derived: true },
      { label: 'gone', manual: false, derived: false },
      { label: 'web', manual: true, derived: false },
      { label: 'zeta', manual: false, derived: true }
    ])
  })
})
