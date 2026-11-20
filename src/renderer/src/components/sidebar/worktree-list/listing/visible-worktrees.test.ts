import { describe, expect, it } from 'vitest'
import { computeVisibleWorktreeIds } from './compute-visible-worktrees'
import type { Repo } from '../../../../../../shared/repo-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host'

function makeWorktree(id: string, repoId: string): Worktree {
  return {
    id,
    repoId,
    path: `/tmp/${id}`,
    head: 'abc123',
    branch: 'refs/heads/main',
    isBare: false,
    isMainWorktree: false,
    displayName: id,
    comment: '',
    linkedIssue: null,
    linkedPR: null,
    linkedLinearIssue: null,
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 0
  }
}

function makeRepo(id: string, displayName: string, path: string): Repo {
  return { id, path, displayName, badgeColor: '#000', addedAt: 0 }
}

type VisibleOptions = Parameters<typeof computeVisibleWorktreeIds>[2]

function visibleOptions(overrides: Partial<VisibleOptions>): VisibleOptions {
  return {
    filterRepoIds: [],
    workspaceTagFilter: [],
    showSleepingWorkspaces: true,
    tabsByWorktree: {},
    ptyIdsByTabId: {},
    browserTabsByWorktree: {},
    worktreeIdsWithLiveAgent: new Set(),
    hideDefaultBranchWorkspace: false,
    hideAutomationGeneratedWorkspaces: false,
    hideCliCreatedWorkspaces: false,
    hideDetachedHeadWorkspaces: false,
    hideWorkspacesFromOtherDevices: false,
    pairedDeviceIdsByEnvironment: new Map(),
    repoMap: new Map(),
    workspaceHostScope: 'all',
    defaultHostId: LOCAL_EXECUTION_HOST_ID,
    worktreeLineageById: {},
    ...overrides
  }
}

describe('computeVisibleWorktreeIds with a typed project query', () => {
  it('keeps workspaces under a matching parent-qualified header or carrying a matching tag', () => {
    const repos = new Map<string, Repo>([
      ['repo1', makeRepo('repo1', 'folder2', '/home/alice/folder1/folder2')],
      ['repo2', makeRepo('repo2', 'docs', '/home/alice/zeta/docs')]
    ])
    const worktreesByRepo = {
      repo1: [makeWorktree('a', 'repo1')],
      repo2: [makeWorktree('b', 'repo2'), { ...makeWorktree('c', 'repo2'), tags: ['billing'] }]
    }
    const ids = (projectQuery: string): string[] =>
      computeVisibleWorktreeIds(
        worktreesByRepo,
        ['a', 'b', 'c'],
        visibleOptions({ repoMap: repos, projectQuery })
      )
    expect(ids('der1/f')).toEqual(['a'])
    expect(ids('BILL')).toEqual(['c'])
    expect(ids('')).toEqual(['a', 'b', 'c'])
  })
})

describe('computeVisibleWorktreeIds with a typed project query', () => {
  it('keeps workspaces under a matching parent-qualified header or carrying a matching tag', () => {
    const repos = new Map<string, Repo>([
      ['repo1', { ...makeRepo('repo1', 'folder2', '#000'), path: '/home/alice/folder1/folder2' }],
      ['repo2', { ...makeRepo('repo2', 'docs', '#111'), path: '/home/alice/zeta/docs' }]
    ])
    const worktreesByRepo = {
      repo1: [makeWorktree('a', 'repo1')],
      repo2: [makeWorktree('b', 'repo2'), { ...makeWorktree('c', 'repo2'), tags: ['billing'] }]
    }
    const ids = (projectQuery: string): string[] =>
      computeVisibleWorktreeIds(
        worktreesByRepo,
        ['a', 'b', 'c'],
        visibleOptions({ repoMap: repos, projectQuery })
      )
    expect(ids('der1/f')).toEqual(['a'])
    expect(ids('BILL')).toEqual(['c'])
    expect(ids('')).toEqual(['a', 'b', 'c'])
  })
})
