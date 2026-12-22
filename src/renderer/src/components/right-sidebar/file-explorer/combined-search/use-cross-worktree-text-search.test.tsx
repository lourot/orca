// @vitest-environment happy-dom

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CrossWorktreeSearchResult } from './cross-worktree-search-roots'
import {
  getCrossWorktreeSearchSession,
  updateCrossWorktreeSearchSession
} from './cross-worktree-search-session'
import { useCrossWorktreeTextSearch } from './use-cross-worktree-text-search'

const mocks = vi.hoisted(() => ({
  runCrossWorktreeSearch: vi.fn(),
  cancelCrossWorktreeSearch: vi.fn(),
  activateFileSearchResultOwner: vi.fn(),
  openFile: vi.fn()
}))

vi.mock('@/store/index', () => {
  const state = {
    repos: [],
    worktreesByRepo: {},
    rightSidebarOpen: true,
    setFileSearchWatchWorktreeIds: vi.fn(),
    fileSearchStateByWorktree: {
      'wt-active': {
        caseSensitive: true,
        wholeWord: false,
        useRegex: false,
        includePattern: '*.ts'
      }
    },
    openFile: mocks.openFile,
    setPendingEditorReveal: vi.fn()
  }
  const useAppStore = (selector: (s: typeof state) => unknown): unknown => selector(state)
  useAppStore.getState = () => state
  return { useAppStore }
})

vi.mock('@/lib/workspace/ownership/worktree-runtime-owner', () => ({
  runtimeEnvironmentIdOrLocalUnlessTwin: () => null
}))

vi.mock('@/lib/file-search-result-activation', () => ({
  activateFileSearchResultOwner: mocks.activateFileSearchResultOwner
}))

vi.mock('./cross-worktree-search-runner', () => ({
  runCrossWorktreeSearch: mocks.runCrossWorktreeSearch,
  cancelCrossWorktreeSearch: mocks.cancelCrossWorktreeSearch
}))

const SINGLE_WORKTREE_TEXT = {
  deferredResults: { results: null, owner: null, query: '' },
  deferredIsLive: false,
  deferredLagging: false,
  textQueryActive: false,
  textRows: [],
  textError: null,
  textNotice: null,
  textPending: false
}

const OWNER = {
  worktreeId: 'repo::/feature',
  runtimeEnvironmentId: null,
  rootPath: '/feature',
  executionHostId: 'local'
}

const FILE_RESULT = {
  filePath: '/feature/src/a.ts',
  relativePath: 'src/a.ts',
  matches: [{ line: 3, column: 2, matchLength: 3, lineContent: 'foo' }]
}

const CROSS_RESULTS: CrossWorktreeSearchResult = {
  groups: [
    {
      id: 'worktree:feature',
      label: 'feature',
      detail: 'repo',
      owner: OWNER,
      result: { files: [FILE_RESULT], totalMatches: 1, truncated: false }
    }
  ],
  summary: { files: [FILE_RESULT], totalMatches: 1, truncated: false },
  unavailableRootCount: 0
}

type Props = { query: string; textLatch: boolean; seedRequestId?: number }

function renderCrossWorktreeSearch(initialProps: Props) {
  const intent = { onSearchText: vi.fn(), retireLatch: vi.fn() }
  const hook = renderHook(
    ({ query, textLatch, seedRequestId }: Props) =>
      useCrossWorktreeTextSearch(SINGLE_WORKTREE_TEXT, {
        activeWorktreeId: 'wt-active',
        worktreePath: '/repo',
        query,
        seedRequestId,
        textIntent: {
          editGeneration: 0,
          textLatch,
          retireLatch: intent.retireLatch,
          onSearchText: intent.onSearchText,
          rerunAfterOptionWrite: vi.fn(),
          settledGeneration: 0
        }
      }),
    { initialProps }
  )
  return { hook, intent }
}

describe('useCrossWorktreeTextSearch', () => {
  beforeEach(() => {
    updateCrossWorktreeSearchSession({
      scope: 'current',
      searchedQuery: null,
      results: null,
      staleResults: null,
      collapsedFiles: new Set()
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('carries text intent across scope changes in both directions', () => {
    const { hook, intent } = renderCrossWorktreeSearch({ query: 'needle', textLatch: true })

    act(() => hook.result.current.crossWorktreeBar.onScopeChange('all-worktrees'))
    expect(intent.retireLatch).toHaveBeenCalled()
    expect(mocks.runCrossWorktreeSearch).toHaveBeenCalledWith(
      'needle',
      expect.objectContaining({ caseSensitive: true, includePattern: '*.ts' })
    )

    act(() => updateCrossWorktreeSearchSession({ searchedQuery: 'needle' }))
    act(() => hook.result.current.crossWorktreeBar.onScopeChange('current'))
    expect(getCrossWorktreeSearchSession().scope).toBe('current')
    expect(intent.onSearchText).toHaveBeenCalledTimes(1)
  })

  it('shows grouped results only while the field still holds the searched text', () => {
    updateCrossWorktreeSearchSession({
      scope: 'all-primary',
      searchedQuery: 'needle',
      results: CROSS_RESULTS
    })
    const { hook } = renderCrossWorktreeSearch({ query: 'needle', textLatch: false })
    expect(hook.result.current.textRows.map((row) => row.type)).toEqual(['scope', 'file', 'match'])

    hook.rerender({ query: 'needles', textLatch: false })
    expect(hook.result.current.textQueryActive).toBe(false)
    expect(hook.result.current.textRows).toEqual([])
  })

  it('opens a cross-worktree match in the worktree that produced it', () => {
    updateCrossWorktreeSearchSession({ scope: 'all-worktrees' })
    const { hook } = renderCrossWorktreeSearch({ query: 'foo', textLatch: false })

    const handled = hook.result.current.openCrossWorktreeRow({
      type: 'match',
      fileResult: FILE_RESULT,
      match: FILE_RESULT.matches[0],
      matchIndex: 0,
      owner: OWNER
    })

    expect(handled).toBe(true)
    expect(mocks.activateFileSearchResultOwner).toHaveBeenCalledWith(OWNER)
    expect(mocks.openFile).toHaveBeenCalledWith(
      expect.objectContaining({ filePath: '/feature/src/a.ts', worktreeId: 'repo::/feature' }),
      expect.anything()
    )
  })

  it('returns to the current scope when a Find in Folder or selection seed arrives', () => {
    updateCrossWorktreeSearchSession({ scope: 'all-worktrees' })
    const { hook } = renderCrossWorktreeSearch({ query: 'foo', textLatch: false })

    hook.rerender({ query: 'foo', textLatch: false, seedRequestId: 1 })

    expect(getCrossWorktreeSearchSession().scope).toBe('current')
  })
})
