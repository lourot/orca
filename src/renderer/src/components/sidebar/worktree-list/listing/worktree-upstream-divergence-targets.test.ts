import { describe, expect, it } from 'vitest'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'
import type { GitUpstreamStatus } from '../../../../../../shared/git/status/git-status-types'
import {
  aggregateUpstreamDivergentRepoIds,
  mergeUpstreamStatuses,
  selectUpstreamDivergenceTargets
} from './worktree-upstream-divergence-targets'

const worktree = (
  id: string,
  overrides: { repoId?: string; isMainWorktree?: boolean; isBare?: boolean } = {}
) => ({
  id,
  path: `/w/${id}`,
  repoId: overrides.repoId ?? 'local-repo',
  isMainWorktree: overrides.isMainWorktree ?? false,
  isBare: overrides.isBare ?? false
})

const status = (ahead: number): GitUpstreamStatus => ({
  hasUpstream: true,
  upstreamName: 'origin/feature',
  ahead,
  behind: 0
})

describe('worktree upstream divergence targets', () => {
  it('includes the primary checkout and skips bare, folder and SSH worktrees', () => {
    const pushTarget = { remoteName: 'fork', branchName: 'feature' }
    const targets = selectUpstreamDivergenceTargets({
      worktrees: [
        worktree('primary', { isMainWorktree: true }),
        worktree('bare', { isBare: true }),
        worktree('folder', { repoId: 'folder-repo' }),
        worktree('ssh', { repoId: 'ssh-repo' }),
        { ...worktree('fork-pr'), pushTarget }
      ],
      repoMap: new Map([
        ['local-repo', { kind: 'git' as const }],
        ['folder-repo', { kind: 'folder' as const }],
        ['ssh-repo', { kind: 'git' as const, connectionId: 'ssh-1' }]
      ]),
      getExecutionHostId: () => LOCAL_EXECUTION_HOST_ID
    })

    expect(targets).toEqual([
      { worktreeId: 'primary', worktreePath: '/w/primary', repoId: 'local-repo' },
      { worktreeId: 'fork-pr', worktreePath: '/w/fork-pr', repoId: 'local-repo', pushTarget }
    ])
  })

  it('prefers a store status written after the sweep started and keeps the sweep otherwise', () => {
    const staleStore = status(9)
    const swept = new Map([
      ['pushed', status(1)],
      ['untouched', status(2)]
    ])
    const afterPush = status(0)

    const merged = mergeUpstreamStatuses({
      swept,
      store: { pushed: afterPush, untouched: staleStore, unswept: status(5) },
      storeAtSweepStart: { pushed: status(1), untouched: staleStore }
    })

    expect(merged.get('pushed')).toBe(afterPush)
    expect(merged.get('untouched')).toBe(swept.get('untouched'))
    expect(merged.has('unswept')).toBe(false)
  })
})

describe('aggregateUpstreamDivergentRepoIds', () => {
  it('flags repos with a worktree ahead of or behind its upstream, never level or untracked ones', () => {
    const upstream = (ahead: number, behind: number, hasUpstream = true): GitUpstreamStatus => ({
      hasUpstream,
      upstreamName: hasUpstream ? 'origin/feature' : undefined,
      ahead,
      behind
    })
    const repoIds = aggregateUpstreamDivergentRepoIds(
      [
        worktree('behind', { repoId: 'r-behind' }),
        worktree('ahead', { repoId: 'r-ahead' }),
        worktree('level', { repoId: 'r-level' }),
        worktree('untracked', { repoId: 'r-untracked' }),
        worktree('unswept', { repoId: 'r-unswept' }),
        worktree('level-sibling', { repoId: 'r-mixed' }),
        worktree('ahead-sibling', { repoId: 'r-mixed' })
      ],
      new Map([
        ['behind', upstream(0, 2)],
        ['ahead', upstream(1, 0)],
        ['level', upstream(0, 0)],
        ['untracked', upstream(3, 0, false)],
        ['level-sibling', upstream(0, 0)],
        ['ahead-sibling', upstream(4, 0)]
      ])
    )
    expect([...repoIds].sort()).toEqual(['r-ahead', 'r-behind', 'r-mixed'])
  })
})
