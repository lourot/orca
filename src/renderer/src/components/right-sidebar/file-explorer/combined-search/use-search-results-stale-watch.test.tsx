// @vitest-environment happy-dom

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsChangedPayload } from '../../../../../../shared/file-watch/filesystem-change-event'
import type { SearchResult } from '../../../../../../shared/file-search/code-search-types'
import type { CrossWorktreeSearchResult, FileSearchRoot } from './cross-worktree-search-roots'
import {
  getCrossWorktreeSearchSession,
  updateCrossWorktreeSearchSession
} from './cross-worktree-search-session'
import { useSearchResultsStaleWatch } from './use-search-results-stale-watch'

const mocks = vi.hoisted(() => ({ setFileSearchWatchWorktreeIds: vi.fn() }))

vi.mock('@/store/index', () => {
  const state = {
    rightSidebarOpen: true,
    setFileSearchWatchWorktreeIds: mocks.setFileSearchWatchWorktreeIds
  }
  const useAppStore = (selector: (s: typeof state) => unknown): unknown => selector(state)
  useAppStore.getState = () => state
  return { useAppStore }
})

vi.mock('@/lib/workspace/ownership/worktree-runtime-owner', () => ({
  runtimeEnvironmentIdOrLocalUnlessTwin: () => null
}))

type HookArgs = Parameters<typeof useSearchResultsStaleWatch>[0]

function makeResult(): SearchResult {
  return { files: [], totalMatches: 1, truncated: false }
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

function makeCrossResults(matchedRootIds: string[]): CrossWorktreeSearchResult {
  return {
    groups: matchedRootIds.map((id) => ({
      id,
      label: id,
      detail: 'repo',
      owner: { worktreeId: `wt-${id}`, runtimeEnvironmentId: null, rootPath: `/roots/${id}` },
      result: makeResult()
    })),
    summary: makeResult(),
    unavailableRootCount: 0
  }
}

function makeArgs(overrides: Partial<HookArgs> = {}): HookArgs {
  return {
    activeWorktreeId: 'wt-active',
    worktreePath: '/repo',
    session: getCrossWorktreeSearchSession(),
    roots: [],
    currentResults: null,
    currentOwner: { worktreeId: 'wt-active', runtimeEnvironmentId: null, rootPath: '/repo' },
    currentPending: false,
    ...overrides
  }
}

function emitFileChange(payload: FsChangedPayload, runtimeEnvironmentId: string | null): void {
  act(() => {
    window.dispatchEvent(
      new CustomEvent('orca:worktree-file-change', { detail: { payload, runtimeEnvironmentId } })
    )
  })
}

function update(rootPath: string): FsChangedPayload {
  return { worktreePath: rootPath, events: [{ kind: 'update', absolutePath: `${rootPath}/a.ts` }] }
}

describe('useSearchResultsStaleWatch', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    updateCrossWorktreeSearchSession({
      scope: 'current',
      results: null,
      staleResults: null,
      loading: false
    })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it.each([
    { name: 'a file update under the searched root', payload: update('/repo'), stale: true },
    {
      name: 'a watcher overflow on the searched root',
      payload: { worktreePath: '/repo', events: [{ kind: 'overflow', absolutePath: '/repo' }] },
      stale: true
    },
    {
      name: 'a directory-only event',
      payload: {
        worktreePath: '/repo',
        events: [{ kind: 'create', absolutePath: '/repo/src', isDirectory: true }]
      },
      stale: false
    },
    { name: 'a change under another root', payload: update('/other'), stale: false },
    {
      name: 'the same path on another runtime environment',
      payload: update('/repo'),
      eventRuntime: 'runtime-b',
      stale: false
    },
    {
      name: 'a change on the runtime environment that produced the results',
      payload: update('/srv'),
      ownerRuntime: 'runtime-b',
      eventRuntime: 'runtime-b',
      stale: true
    },
    {
      name: 'a local change when the results came from a runtime environment',
      payload: update('/srv'),
      ownerRuntime: 'runtime-b',
      stale: false
    }
  ] satisfies {
    name: string
    payload: FsChangedPayload
    ownerRuntime?: string
    eventRuntime?: string
    stale: boolean
  }[])(
    'current scope: $name marks stale = $stale',
    ({ payload, ownerRuntime, eventRuntime, stale }) => {
      const args = makeArgs(
        ownerRuntime
          ? {
              currentOwner: {
                worktreeId: 'wt-active',
                runtimeEnvironmentId: ownerRuntime,
                rootPath: '/srv'
              }
            }
          : {}
      )
      const hook = renderHook((props: HookArgs) => useSearchResultsStaleWatch(props), {
        initialProps: args
      })
      // Results that arrive while the field is shown start fresh.
      hook.rerender({ ...args, currentResults: makeResult() })
      expect(hook.result.current.stale).toBe(false)

      emitFileChange(payload, eventRuntime ?? null)

      expect(hook.result.current.stale).toBe(stale)
    }
  )

  it('treats results kept while the field was unmounted as outdated', () => {
    const args = makeArgs({ currentResults: makeResult() })
    const { result } = renderHook(() => useSearchResultsStaleWatch(args))

    expect(result.current.stale).toBe(true)
  })

  it('applies a change seen while a search runs once that search finishes, and only then', () => {
    const args = makeArgs()
    const hook = renderHook((props: HookArgs) => useSearchResultsStaleWatch(props), {
      initialProps: args
    })
    hook.rerender({ ...args, currentPending: true })
    emitFileChange(update('/repo'), null)
    hook.rerender({ ...args, currentResults: makeResult() })
    expect(hook.result.current.stale).toBe(true)

    hook.rerender({ ...args, currentPending: true })
    hook.rerender({ ...args, currentResults: makeResult() })
    expect(hook.result.current.stale).toBe(false)
  })

  it('cross-worktree scope watches capped roots, matched first, and reports the rest untracked', () => {
    const roots = Array.from({ length: 34 }, (_, index) => makeRoot(`r${index}`))
    const results = makeCrossResults(['r33'])
    updateCrossWorktreeSearchSession({ scope: 'all-worktrees', results })
    const args = makeArgs({ session: getCrossWorktreeSearchSession(), roots })
    const { result } = renderHook(() => useSearchResultsStaleWatch(args))

    const watchedIds = mocks.setFileSearchWatchWorktreeIds.mock.lastCall?.[0]
    expect(watchedIds).toHaveLength(32)
    expect(watchedIds?.[0]).toBe('wt-r33')
    expect(result.current.untrackedRootCount).toBe(2)

    // r32 is past the cap, so its changes are never seen.
    emitFileChange(update('/roots/r32'), null)
    expect(getCrossWorktreeSearchSession().staleResults).toBeNull()
    emitFileChange(update('/roots/r33'), null)
    expect(getCrossWorktreeSearchSession().staleResults).toBe(results)
  })

  it('keeps cross-worktree results fresh across a remount for another worktree, not across leaving', () => {
    const results = makeCrossResults(['a'])
    updateCrossWorktreeSearchSession({ scope: 'all-primary', results })
    const args = makeArgs({ session: getCrossWorktreeSearchSession(), roots: [makeRoot('a')] })

    // Opening a result switches worktree: the field unmounts and remounts in one commit.
    const first = renderHook(() => useSearchResultsStaleWatch(args))
    first.unmount()
    const second = renderHook(() => useSearchResultsStaleWatch(args))
    act(() => vi.runAllTimers())
    expect(getCrossWorktreeSearchSession().staleResults).toBeNull()

    second.unmount()
    act(() => vi.runAllTimers())
    expect(getCrossWorktreeSearchSession().staleResults).toBe(results)
    expect(mocks.setFileSearchWatchWorktreeIds.mock.lastCall).toEqual([[]])
  })
})
