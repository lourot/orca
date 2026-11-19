import { describe, expect, it } from 'vitest'
import {
  WORKTREE_TAG_COLORS,
  assignWorktreeTagColors,
  resolveWorktreeTagColor
} from './worktree-tag-colors'

const [first, second, third] = WORKTREE_TAG_COLORS

type AssignCase = {
  name: string
  tags: string[]
  assigned: Record<string, string>
  added: Record<string, string>
}

describe('worktree tag colors', () => {
  it.each<AssignCase>([
    {
      name: 'gives new tags distinct colors',
      tags: ['a', 'b'],
      assigned: {},
      added: { a: first, b: second }
    },
    {
      name: 'skips the colors already taken',
      tags: ['c'],
      assigned: { a: first, b: second },
      added: { c: third }
    },
    {
      name: 'never recolors a saved tag',
      tags: ['A', 'b'],
      assigned: { a: third },
      added: { b: first }
    },
    {
      name: 'treats spellings of one tag as one',
      tags: ['Ops', 'ops'],
      assigned: {},
      added: { ops: first }
    },
    {
      name: 'ignores a saved color outside the palette',
      tags: ['b'],
      assigned: { a: '#123456' },
      added: { b: first }
    }
  ])('$name', ({ tags, assigned, added }) => {
    expect(assignWorktreeTagColors(tags, assigned)).toEqual(added)
  })

  it('reuses colors only once every palette color is taken', () => {
    const tags = Array.from({ length: WORKTREE_TAG_COLORS.length + 1 }, (_, index) => `t${index}`)
    const colors = Object.values(assignWorktreeTagColors(tags, {}))
    expect(new Set(colors.slice(0, -1)).size).toBe(WORKTREE_TAG_COLORS.length)
    expect(colors.at(-1)).toBe(first)
  })

  it('resolves a saved color case-insensitively and a stable fallback otherwise', () => {
    expect(resolveWorktreeTagColor('Ops', { ops: '#ABCDEF' })).toBe('#abcdef')
    expect(resolveWorktreeTagColor('constructor', {})).toBe(
      resolveWorktreeTagColor('Constructor', undefined)
    )
    expect(WORKTREE_TAG_COLORS).toContain(resolveWorktreeTagColor('constructor', {}))
  })
})
