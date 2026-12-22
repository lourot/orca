import { describe, expect, it } from 'vitest'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import {
  buildGroupedSearchRows,
  getFileSearchRoots,
  selectWatchedFileSearchRoots,
  type FileSearchRoot
} from './cross-worktree-search-roots'

function makeRepo(overrides: Partial<Repo> = {}): Repo {
  return {
    id: 'repo-local',
    path: '/projects/local',
    displayName: 'Local',
    badgeColor: '#111111',
    addedAt: 1,
    ...overrides
  }
}

function makeWorktree(overrides: Partial<Worktree> = {}): Worktree {
  return {
    id: 'repo-local::/projects/local',
    repoId: 'repo-local',
    path: '/projects/local',
    head: 'head',
    branch: 'main',
    isBare: false,
    isMainWorktree: true,
    displayName: 'main',
    comment: '',
    linkedIssue: null,
    linkedPR: null,
    linkedLinearIssue: null,
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 1,
    ...overrides
  }
}

function makeRoot(id: string): FileSearchRoot {
  return {
    id,
    worktreeId: `wt-${id}`,
    repoId: 'repo',
    path: `/roots/${id}`,
    repoName: 'repo',
    worktreeName: id,
    executionHostId: 'local'
  }
}

describe('getFileSearchRoots', () => {
  it('returns every local primary checkout while excluding remote and folder repos', () => {
    const repos = [
      makeRepo(),
      makeRepo({ id: 'repo-remote', path: '/remote/repo', connectionId: 'ssh-1' }),
      makeRepo({ id: 'repo-folder', path: '/projects/folder', kind: 'folder' }),
      makeRepo({ id: 'repo-second', path: '/projects/second', displayName: 'Second' })
    ]

    expect(
      getFileSearchRoots('all-primary', { repos, worktreesByRepo: {} }).map((root) => root.path)
    ).toEqual(['/projects/local', '/projects/second'])
  })

  it('includes local linked worktrees and adds a missing primary checkout once', () => {
    const repo = makeRepo()
    const linked = makeWorktree({
      id: 'repo-local::/worktrees/feature',
      path: '/worktrees/feature',
      displayName: 'feature',
      isMainWorktree: false
    })
    const remote = makeWorktree({
      id: 'repo-local::/remote/feature',
      path: '/remote/feature',
      displayName: 'remote feature',
      hostId: 'ssh:ssh-1'
    })

    expect(
      getFileSearchRoots('all-worktrees', {
        repos: [repo],
        worktreesByRepo: { [repo.id]: [linked, remote] }
      }).map((root) => [root.path, root.worktreeId])
    ).toEqual([
      ['/worktrees/feature', 'repo-local::/worktrees/feature'],
      ['/projects/local', 'repo-local::/projects/local']
    ])
  })
})

describe('selectWatchedFileSearchRoots', () => {
  it.each([
    {
      name: 'under the cap keeps every root, matched first',
      matched: ['c'],
      max: 4,
      expected: ['c', 'a', 'b', 'd']
    },
    {
      name: 'over the cap keeps matched roots before unmatched ones',
      matched: ['d', 'b'],
      max: 3,
      expected: ['b', 'd', 'a']
    },
    {
      name: 'more matched roots than the cap keeps the first matched ones',
      matched: ['a', 'b', 'c', 'd'],
      max: 2,
      expected: ['a', 'b']
    }
  ])('$name', ({ matched, max, expected }) => {
    const roots = ['a', 'b', 'c', 'd'].map(makeRoot)

    expect(
      selectWatchedFileSearchRoots(roots, new Set(matched), max).map((root) => root.id)
    ).toEqual(expected)
  })
})

describe('buildGroupedSearchRows', () => {
  it('heads each worktree group and gives its rows the owner that opens them', () => {
    const owner = { worktreeId: 'repo::/feature', runtimeEnvironmentId: null }
    const rows = buildGroupedSearchRows(
      [
        {
          id: 'worktree:feature',
          label: 'feature',
          detail: 'Local',
          owner,
          result: {
            totalMatches: 1,
            truncated: false,
            files: [
              {
                filePath: '/feature/src/a.ts',
                relativePath: 'src/a.ts',
                matches: [{ line: 3, column: 1, matchLength: 3, lineContent: 'foo' }]
              }
            ]
          }
        }
      ],
      new Set()
    )

    expect(rows).toMatchObject([
      { type: 'scope', id: 'worktree:feature', label: 'feature', detail: 'Local' },
      { type: 'file', owner: { worktreeId: 'repo::/feature' } },
      { type: 'match', owner: { worktreeId: 'repo::/feature' } }
    ])
  })
})
