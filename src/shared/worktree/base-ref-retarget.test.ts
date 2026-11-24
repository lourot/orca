import { describe, expect, it } from 'vitest'
import { planBaseRefRetargets } from './base-ref-retarget'

describe('planBaseRefRetargets', () => {
  it.each([
    ['bare branch name', 'feature-a', 'origin/main', ['wt-child'], 'origin/main'],
    ['full local ref', 'refs/heads/feature-a', 'origin/main', ['wt-child'], 'origin/main'],
    [
      'remote copy that outlives the local branch',
      'origin/feature-a',
      'origin/main',
      [],
      undefined
    ],
    ['branch sharing only a prefix', 'refs/heads/feature-a-2', 'origin/main', [], undefined],
    ['deleted worktree without its own base', 'feature-a', undefined, ['wt-child'], undefined],
    [
      'deleted worktree based on itself',
      'feature-a',
      'refs/heads/feature-a',
      ['wt-child'],
      undefined
    ]
  ])('child with base %s', (_case, childBaseRef, removedBaseRef, expectedIds, expectedBaseRef) => {
    const retargets = planBaseRefRetargets({
      deletedBranch: 'feature-a',
      removedWorktreeId: 'wt-removed',
      removedBaseRef,
      candidates: [
        { worktreeId: 'wt-removed', baseRef: 'refs/heads/feature-a' },
        { worktreeId: 'wt-child', baseRef: childBaseRef },
        { worktreeId: 'wt-unrelated' }
      ]
    })
    expect(retargets.map((retarget) => retarget.worktreeId)).toEqual(expectedIds)
    for (const retarget of retargets) {
      expect(retarget.baseRef).toBe(expectedBaseRef)
    }
  })
})
