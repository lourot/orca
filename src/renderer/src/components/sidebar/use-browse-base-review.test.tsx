// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useBrowseBaseReview } from './use-browse-base-review'
import { useAddRepoLocalFolderFlow } from './project-admission/dialog/useAddRepoLocalFolderFlow'
import { useAddRepoServerPathFlow } from './project-admission/dialog/useAddRepoServerPathFlow'
import type { Repo } from '../../../../shared/repository/repo-types'

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }))
const repo: Repo = {
  id: 'project',
  path: '/project',
  displayName: 'Project',
  badgeColor: '#000',
  addedAt: 0
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function localSetup() {
  const review = vi.fn()
  const complete = vi.fn()
  const pickFolders = vi.fn().mockResolvedValue([repo.path])
  vi.stubGlobal('api', { repos: { pickFolders } })
  const options: Parameters<typeof useAddRepoLocalFolderFlow>[0] = {
    isOpen: true,
    droppedLocalPath: '',
    activeRuntimeEnvironmentId: null,
    addRepoPath: vi.fn().mockResolvedValue(repo),
    openModal: vi.fn(),
    closeModal: vi.fn(),
    fetchWorktrees: vi.fn().mockResolvedValue(true),
    scanNestedRepos: vi.fn().mockResolvedValue(null),
    setActiveNestedScanId: vi.fn(),
    setNestedScanInProgress: vi.fn(),
    showNestedRepoReview: vi.fn(),
    onGitRepoReady: complete,
    onBrowseReposReady: review,
    setIsAdding: vi.fn(),
    setAddProjectBusyLabel: vi.fn()
  }
  return { options, review, complete, pickFolders }
}

describe('Browse base review flow routing', () => {
  it('reviews a local Browse pick but completes a dropped folder immediately', async () => {
    const { options, review, complete } = localSetup()
    const { result } = renderHook(() => useAddRepoLocalFolderFlow(options))
    await act(async () => result.current.handleBrowse())
    expect(review).toHaveBeenCalledWith([{ repo, selectedPath: repo.path }], 'local_folder_picker')
    expect(complete).not.toHaveBeenCalled()
    review.mockClear()
    await act(async () => result.current.handleAddLocalPath(repo.path, 'local_folder_picker'))
    expect(review).not.toHaveBeenCalled()
    expect(complete).toHaveBeenCalledWith(repo.id, 'local_folder_picker', 'local')
  })

  it('collects all picked projects before reviewing a batch', async () => {
    const { options, review, complete, pickFolders } = localSetup()
    pickFolders.mockResolvedValue(['/one', '/two'])
    options.addRepoPath = vi.fn(async (path) => ({ ...repo, id: path, path }))
    const { result } = renderHook(() => useAddRepoLocalFolderFlow(options))
    await act(async () => result.current.handleBrowse())
    expect(
      review.mock.calls[0]?.[0].map((entry: { selectedPath: string }) => entry.selectedPath)
    ).toEqual(['/one', '/two'])
    expect(complete).not.toHaveBeenCalled()
  })

  it('drops a local add result after the flow resets', async () => {
    const { options, review, complete } = localSetup()
    let resolveAdd: (value: Repo) => void = () => {}
    options.addRepoPath = vi.fn(
      () =>
        new Promise<Repo>((resolve) => {
          resolveAdd = resolve
        })
    )
    const { result } = renderHook(() => useAddRepoLocalFolderFlow(options))
    let picking: Promise<void> = Promise.resolve()
    await act(async () => {
      picking = result.current.handleBrowse()
      await Promise.resolve()
      await Promise.resolve()
    })
    act(() => result.current.resetLocalFolderFlow())
    await act(async () => {
      resolveAdd(repo)
      await picking
    })
    expect(review).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
  })

  it('reviews a host Browse path while ordinary host-path imports bypass it', async () => {
    const review = vi.fn()
    const complete = vi.fn()
    const ownedRepo: Repo = { ...repo, executionHostId: 'runtime:server' }
    const options: Parameters<typeof useAddRepoServerPathFlow>[0] = {
      addRepoPath: vi.fn().mockResolvedValue(ownedRepo),
      addNonGitFolder: vi.fn(),
      activeRuntimeEnvironmentId: 'server',
      closeModal: vi.fn(),
      fetchWorktrees: vi.fn(),
      getNestedRepoRuntimeKind: () => 'runtime',
      scanNestedRepos: vi.fn().mockResolvedValue(null),
      setActiveNestedScanId: vi.fn(),
      setNestedScanInProgress: vi.fn(),
      showNestedRepoReview: vi.fn(),
      onGitRepoReady: complete,
      onBrowseReposReady: review,
      setAddProjectBusyLabel: vi.fn(),
      onWindowsDriveRefusal: vi.fn()
    }
    const { result } = renderHook(() => useAddRepoServerPathFlow(options))
    act(() => result.current.setServerPath(repo.path))
    await act(async () => result.current.handleAddServerPath('git', true))
    expect(review).toHaveBeenCalledWith(
      [{ repo: ownedRepo, selectedPath: repo.path }],
      'runtime_server_path'
    )
    expect(complete).not.toHaveBeenCalled()
    await act(async () => result.current.handleAddServerPath('git'))
    expect(complete).toHaveBeenCalledWith(repo.id, 'runtime_server_path', 'runtime:server')
  })

  it('retains Browse origin during a WSL host handoff and resets it on close', async () => {
    const setStep = vi.fn()
    const complete = vi.fn()
    const { result } = renderHook(() => useBrowseBaseReview(setStep, complete))
    act(() =>
      result.current.browse(
        { kind: 'local', id: 'local' },
        { browseLocal: vi.fn(), browseRuntime: vi.fn() }
      )
    )
    act(() => result.current.resets.clearBaseReview())
    expect(result.current.browseOrigin.current).toBe(true)
    act(() =>
      result.current.reviewBrowseBases([{ repo, selectedPath: repo.path }], 'local_folder_picker')
    )
    expect(setStep).toHaveBeenLastCalledWith('base')
    await act(async () => result.current.baseReview?.onComplete())
    expect(complete).toHaveBeenCalledWith(repo.id, 'local_folder_picker', 'local')
    act(() => result.current.resets.resetBaseReview())
    expect(result.current.browseOrigin.current).toBe(false)
    expect(result.current.baseReview).toBeNull()
  })

  it('does not treat a new host drop as part of an earlier cancelled Browse attempt', () => {
    const initialProps: { dropped: { hostId: 'runtime:server'; path: string } | null } = {
      dropped: null
    }
    const { result, rerender } = renderHook(
      ({ dropped }: { dropped: { hostId: 'runtime:server'; path: string } | null }) =>
        useBrowseBaseReview(vi.fn(), vi.fn(), dropped),
      { initialProps }
    )
    act(() =>
      result.current.browse(
        { kind: 'local', id: 'local' },
        { browseLocal: vi.fn(), browseRuntime: vi.fn() }
      )
    )
    expect(result.current.browseOrigin.current).toBe(true)
    rerender({ dropped: { hostId: 'runtime:server', path: '/dropped' } })
    expect(result.current.browseOrigin.current).toBe(false)
  })
})
