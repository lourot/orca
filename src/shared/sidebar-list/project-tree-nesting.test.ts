import { describe, expect, it } from 'vitest'
import type { Worktree } from '../worktree/types'
import { getWorktreeHostIdentity } from '../worktree/host-qualified-identity'
import { getProjectTreeOccurrenceOptions } from './project-tree-nesting'

function worktree(id: string): Worktree {
  return { id, repoId: 'repo', hostId: 'local', path: `/repo/${id}` } as Worktree
}

describe('getProjectTreeOccurrenceOptions', () => {
  it('nests only children that passed the filters under a visible display parent', () => {
    const parent = worktree('parent')
    const child = worktree('child')
    const options = (visible: Worktree[]) =>
      getProjectTreeOccurrenceOptions(
        {
          groupBy: 'repo',
          worktrees: visible,
          lineageById: {},
          worktreeMap: new Map([
            [parent.id, parent],
            [child.id, child]
          ]),
          filterRepoIds: [],
          projectParents: new Map([[getWorktreeHostIdentity(child), parent]])
        },
        []
      ).naturalChildrenByParentIdentity
    const parentKey = getWorktreeHostIdentity(parent)

    expect(options([parent, child])?.get(parentKey)).toEqual([child])
    expect(options([parent])?.get(parentKey)).toBeUndefined()
  })
})
