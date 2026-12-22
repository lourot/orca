import { describe, expect, it } from 'vitest'
import { getMobileWorkspaceLineageChildren } from './mobile-workspace-lineage'
import type { Worktree } from '../workspace-list/workspace-list-types'

function worktree(overrides: Partial<Worktree> = {}): Worktree {
  return {
    workspaceKind: 'git',
    worktreeId: 'worktree',
    repoId: 'repo-1',
    repo: 'orca',
    branch: 'feature/mobile-parity',
    displayName: 'worktree',
    path: '/tmp/worktree',
    liveTerminalCount: 0,
    hasAttachedPty: false,
    unread: false,
    isPinned: false,
    linkedPR: null,
    status: 'inactive',
    agents: [],
    ...overrides
  }
}

describe('project display parents on the phone', () => {
  it('uses the desktop parent on the matching host and keeps an older host on stored lineage', () => {
    const rows = ['parent', 'base', 'child'].flatMap((id) =>
      (['local', 'ssh:peer'] as const).map((hostId) =>
        worktree({ worktreeId: id, hostId, parentWorktreeId: id === 'child' ? 'parent' : null })
      )
    )
    const children = getMobileWorkspaceLineageChildren(rows, undefined, [], undefined, [
      { child: 'local|child', parent: 'base' }
    ])
    expect([...children].map(([key, items]) => [key, items.map((item) => item.hostId)])).toEqual([
      ['local|base', ['local']],
      ['ssh:peer|parent', ['ssh:peer']]
    ])
  })
  it('keeps an explicit root and rejects a replaced parent even when an inferred edge exists', () => {
    const rows = [
      worktree({ worktreeId: 'old' }),
      worktree({ worktreeId: 'new', worktreeInstanceId: 'replacement' }),
      worktree({ worktreeId: 'child', parentWorktreeId: 'old' }),
      worktree({ worktreeId: 'root', parentWorktreeId: 'old' })
    ]
    expect(
      getMobileWorkspaceLineageChildren(rows, undefined, [], undefined, [
        { child: 'local|child', parent: 'new', parentInstance: 'original' },
        { child: 'local|root', parent: null }
      ])
    ).toEqual(new Map())
  })
})
