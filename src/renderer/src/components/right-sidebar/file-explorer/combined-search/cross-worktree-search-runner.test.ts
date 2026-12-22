import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchResult } from '../../../../../../shared/file-search/code-search-types'
import { runCrossWorktreeSearch } from './cross-worktree-search-runner'
import {
  getCrossWorktreeSearchSession,
  noteCrossWorktreeFileChange,
  retainCrossWorktreeSearchView,
  updateCrossWorktreeSearchSession
} from './cross-worktree-search-session'

const mocks = vi.hoisted(() => ({
  runtimeTargetForWorkspaceOwner: vi.fn(),
  searchRuntimeFiles: vi.fn()
}))

vi.mock('@/lib/workspace/ownership/resolve-owner', () => ({
  runtimeTargetForWorkspaceOwner: mocks.runtimeTargetForWorkspaceOwner
}))

vi.mock('@/runtime/files/search/runtime-file-search-client', () => ({
  searchRuntimeFiles: mocks.searchRuntimeFiles
}))

vi.mock('@/store/index', () => ({
  useAppStore: {
    getState: () => ({
      repos: [
        {
          id: 'repo-zeta',
          path: '/projects/zeta',
          displayName: 'Zeta',
          badgeColor: '',
          addedAt: 1
        },
        {
          id: 'repo-alpha',
          path: '/projects/alpha',
          displayName: 'Alpha',
          badgeColor: '',
          addedAt: 1
        },
        {
          id: 'repo-empty',
          path: '/projects/empty',
          displayName: 'Empty',
          badgeColor: '',
          addedAt: 1
        }
      ],
      worktreesByRepo: {},
      setFileSearchWatchWorktreeIds: vi.fn()
    })
  }
}))

function resultFor(rootPath: string): SearchResult {
  if (rootPath === '/projects/empty') {
    return { files: [], totalMatches: 0, truncated: false }
  }
  return {
    files: [
      {
        filePath: `${rootPath}/src/a.ts`,
        relativePath: 'src/a.ts',
        matches: [{ line: 2, column: 1, matchLength: 3, lineContent: 'foo' }]
      }
    ],
    totalMatches: 1,
    truncated: false
  }
}

const OPTIONS = { caseSensitive: false, wholeWord: false, useRegex: false }

async function runAndSettle(query: string): Promise<void> {
  runCrossWorktreeSearch(query, OPTIONS)
  await vi.advanceTimersByTimeAsync(300)
}

describe('runCrossWorktreeSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    updateCrossWorktreeSearchSession({ scope: 'all-primary', results: null, staleResults: null })
    mocks.runtimeTargetForWorkspaceOwner.mockReturnValue({ kind: 'local' })
    mocks.searchRuntimeFiles.mockImplementation((_context, options) =>
      Promise.resolve(resultFor(options.rootPath))
    )
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('groups matches per worktree, sorted by repository, each keeping the owner that produced it', async () => {
    await runAndSettle('foo')

    const { results, searchedQuery, loading } = getCrossWorktreeSearchSession()
    expect({ searchedQuery, loading }).toEqual({ searchedQuery: 'foo', loading: false })
    expect(
      results?.groups.map((group) => [group.detail, group.owner.worktreeId, group.owner.rootPath])
    ).toEqual([
      ['Alpha', 'repo-alpha::/projects/alpha', '/projects/alpha'],
      ['Zeta', 'repo-zeta::/projects/zeta', '/projects/zeta']
    ])
    expect(results?.summary.totalMatches).toBe(2)
  })

  it('counts a root whose owner cannot be placed as unavailable instead of guessing a host', async () => {
    mocks.runtimeTargetForWorkspaceOwner.mockImplementation((_state, ref) =>
      ref.workspaceId === 'repo-zeta::/projects/zeta' ? null : { kind: 'local' }
    )

    await runAndSettle('foo')

    const { results } = getCrossWorktreeSearchSession()
    expect(results?.groups.map((group) => group.detail)).toEqual(['Alpha'])
    expect(results?.unavailableRootCount).toBe(1)
    expect(mocks.searchRuntimeFiles).toHaveBeenCalledTimes(2)
  })

  it('leaves results outdated when a watched root changed while the search ran', async () => {
    const release = retainCrossWorktreeSearchView()

    await runAndSettle('foo')
    const fresh = getCrossWorktreeSearchSession()
    expect(fresh.staleResults).toBeNull()

    runCrossWorktreeSearch('foo', OPTIONS)
    noteCrossWorktreeFileChange()
    await vi.advanceTimersByTimeAsync(300)
    const changed = getCrossWorktreeSearchSession()
    expect(changed.staleResults).toBe(changed.results)

    release()
  })
})
