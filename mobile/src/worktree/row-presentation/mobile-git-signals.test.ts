import { describe, expect, it } from 'vitest'
import { ProjectSectionCatalogSchema } from '../../../../src/shared/sidebar-list/catalog/project-section-catalog-schema'
import type { Worktree } from '../workspace-list/workspace-list-types'
import { indexMobileGitSignals } from './mobile-git-signals'

function row(
  worktreeId: string,
  hostId: Worktree['hostId'],
  overrides: Partial<Worktree> = {}
): Worktree {
  return {
    worktreeId,
    hostId,
    displayName: worktreeId,
    repoId: 'repo',
    repo: 'orca',
    branch: 'feature',
    path: `/workspaces/${worktreeId}`,
    liveTerminalCount: 0,
    hasAttachedPty: false,
    unread: false,
    isPinned: false,
    linkedPR: null,
    ...overrides
  }
}

describe('indexMobileGitSignals', () => {
  it('retains a behind-only remote comparison without lighting either project dot', () => {
    const { localGitSignals } = ProjectSectionCatalogSchema.parse({
      repos: [],
      projects: [],
      setups: [],
      projectOrderBy: 'manual',
      localGitSignals: [
        {
          worktreeId: 'main',
          repoId: 'repo',
          dirty: false,
          ahead: false,
          comparison: { kind: 'remote', target: 'origin/main', ahead: 0, behind: 4 }
        }
      ]
    })
    const result = indexMobileGitSignals(
      localGitSignals,
      [row('main', 'local', { isMainWorktree: true })],
      new Map()
    )
    expect(result.rows.get('local|main')?.comparison).toEqual({
      kind: 'remote',
      target: 'origin/main',
      ahead: 0,
      behind: 4
    })
    expect(result.projects.size).toBe(0)
  })

  it('combines local siblings without marking remote copies or replacements', () => {
    const signals = [
      { worktreeId: 'a', repoId: 'repo', dirty: true, ahead: false },
      { worktreeId: 'b', repoId: 'repo', dirty: false, ahead: true },
      { worktreeId: 'c', repoId: 'other', dirty: true, ahead: true, instanceId: 'old' }
    ]
    const result = indexMobileGitSignals(
      signals,
      [
        row('a', 'local'),
        row('a', 'ssh:host'),
        row('b', 'local'),
        row('c', 'local', { repoId: 'other', worktreeInstanceId: 'new' })
      ],
      new Map()
    )
    expect([...result.rows.keys()]).toEqual(['local|a', 'local|b'])
    expect([...result.projects]).toEqual([['repo', { dirty: true, ahead: true }]])
  })
})
