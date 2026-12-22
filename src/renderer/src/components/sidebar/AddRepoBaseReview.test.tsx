// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render as renderUI,
  screen,
  waitFor
} from '@testing-library/react'
import type { ReactNode } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree, DetectedWorktreeListResult } from '../../../../shared/worktree/types'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { AddRepoBaseReview } from './AddRepoBaseReview'
import { suggestBrowseProjectBase } from './browse-project-base'

const mocks = vi.hoisted(() => {
  const state: {
    repos: Repo[]
    settings: object
    worktreesByRepo: Record<string, Worktree[]>
    detectedWorktreesByRepo: Record<string, DetectedWorktreeListResult>
    updateRepo: ReturnType<typeof vi.fn>
  } = {
    repos: [],
    settings: {},
    worktreesByRepo: {},
    detectedWorktreesByRepo: {},
    updateRepo: vi.fn()
  }
  return { state, search: vi.fn(), watch: vi.fn() }
})
vi.mock('@/store', () => ({
  useAppStore: Object.assign(
    (select: (state: typeof mocks.state) => unknown) => select(mocks.state),
    {
      getState: () => mocks.state
    }
  )
}))
vi.mock('@/runtime/source-control/references/runtime-repo-client', () => ({
  searchRuntimeRepoBaseRefs: mocks.search,
  watchRuntimeRepoBaseRefDefault: mocks.watch
}))
vi.mock('@/lib/workspace/activation/worktree-activation', () => ({
  activateAndRevealWorktree: vi.fn()
}))
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }))

const repo: Repo = {
  id: 'repo-1',
  path: '/repo',
  displayName: 'Project',
  badgeColor: '#000',
  addedAt: 0
}
const project = { repo, selectedPath: '/repo' }
function render(ui: ReactNode) {
  return renderUI(<Dialog open>{ui}</Dialog>)
}
const checkout = makeWorktree({
  id: 'repo-1::/repo',
  repoId: repo.id,
  path: repo.path,
  branch: 'refs/heads/develop',
  isMainWorktree: true
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.repos = [repo]
  mocks.state.worktreesByRepo = { [repo.id]: [checkout] }
  mocks.state.detectedWorktreesByRepo = {}
  mocks.state.updateRepo.mockResolvedValue(true)
  mocks.search.mockResolvedValue(['release'])
  mocks.watch.mockImplementation((_host, _repo, handlers) => {
    handlers.onResult({ defaultBaseRef: 'origin/main', remoteCount: 1 })
    return vi.fn()
  })
})
afterEach(cleanup)

describe('Browse folder default base review', () => {
  it('keeps branch edits local and waits for the owner-qualified save before completion', async () => {
    const complete = vi.fn()
    const ownedRepo: Repo = { ...repo, executionHostId: 'runtime:server' }
    mocks.state.worktreesByRepo = { [repo.id]: [{ ...checkout, hostId: 'runtime:server' }] }
    render(
      <AddRepoBaseReview
        projects={[{ repo: ownedRepo, selectedPath: '/repo' }]}
        onComplete={complete}
      />
    )
    expect(screen.getByText('develop')).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Search branches' }), {
      target: { value: 'release' }
    })
    fireEvent.click(await screen.findByRole('button', { name: 'release' }))
    expect(mocks.state.updateRepo).not.toHaveBeenCalled()
    let finishSave: (result: boolean) => void = () => {}
    mocks.state.updateRepo.mockReturnValue(
      new Promise<boolean>((resolve) => {
        finishSave = resolve
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(mocks.state.updateRepo).toHaveBeenCalledWith(
      repo.id,
      { worktreeBaseRef: 'release' },
      { hostId: 'runtime:server' }
    )
    expect(complete).not.toHaveBeenCalled()
    await act(async () => finishSave(true))
    expect(complete).toHaveBeenCalledTimes(1)
  })

  it('retries only unsaved batch choices after a partial failure', async () => {
    const second = {
      repo: { ...repo, id: 'repo-2', displayName: 'Second', worktreeBaseRef: 'old' },
      selectedPath: '/second'
    }
    const complete = vi.fn()
    mocks.state.updateRepo
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true)
    render(<AddRepoBaseReview projects={[project, project, second]} onComplete={complete} />)
    const primaryButtons = screen.getAllByRole('button', { name: 'Use Primary' })
    fireEvent.click(primaryButtons[1])
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('alert')
    expect(complete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(complete).toHaveBeenCalledTimes(1))
    expect(mocks.state.updateRepo.mock.calls.map(([id]) => id)).toEqual([
      'repo-1',
      'repo-2',
      'repo-2'
    ])
  })

  it('opens on Skip without persisting the suggested base', async () => {
    const complete = vi.fn()
    render(<AddRepoBaseReview projects={[project]} onComplete={complete} />)
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }))
    await waitFor(() => expect(complete).toHaveBeenCalledOnce())
    expect(mocks.state.updateRepo).not.toHaveBeenCalled()
  })

  it('does not complete a closed review when an in-flight save resolves', async () => {
    let finishSave: (result: boolean) => void = () => {}
    mocks.state.updateRepo.mockReturnValue(
      new Promise<boolean>((resolve) => {
        finishSave = resolve
      })
    )
    const complete = vi.fn()
    const view = render(<AddRepoBaseReview projects={[project]} onComplete={complete} />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    view.unmount()
    await act(async () => finishSave(true))
    expect(complete).not.toHaveBeenCalled()
  })

  it.each([
    ['origin/main', true],
    [null, false]
  ])('handles a detached checkout with detected primary %s', async (primary, canContinue) => {
    mocks.state.worktreesByRepo = { [repo.id]: [{ ...checkout, branch: '' }] }
    mocks.watch.mockImplementation((_host, _repo, handlers) => {
      handlers.onResult({ defaultBaseRef: primary, remoteCount: 0 })
      return vi.fn()
    })
    render(<AddRepoBaseReview projects={[project]} onComplete={vi.fn()} />)
    const button = screen.getByRole('button', { name: 'Continue' })
    expect(button.hasAttribute('disabled')).toBe(!canContinue)
    expect(screen.getByRole('button', { name: 'Skip for now' }).hasAttribute('disabled')).toBe(
      false
    )
  })

  it('preserves a saved base and ignores a different host with the same project id', () => {
    expect(
      suggestBrowseProjectBase({ ...project, repo: { ...repo, worktreeBaseRef: 'saved' } }, [
        checkout
      ])
    ).toBe('saved')
    expect(
      suggestBrowseProjectBase(project, [{ ...checkout, hostId: 'runtime:other' }])
    ).toBeUndefined()
    expect(suggestBrowseProjectBase(project, [{ ...checkout, path: '/sibling' }])).toBeUndefined()
  })

  it('uses the selected linked checkout and canonical registration path for aliases', () => {
    const linked = {
      ...checkout,
      path: '/repo/linked',
      branch: 'refs/heads/linked',
      isMainWorktree: false
    }
    expect(
      suggestBrowseProjectBase({ ...project, selectedPath: '/repo/linked/src' }, [checkout, linked])
    ).toBe('linked')
    expect(suggestBrowseProjectBase({ ...project, selectedPath: '/alias' }, [checkout])).toBe(
      'develop'
    )
    expect(
      suggestBrowseProjectBase(
        { ...project, repo: { ...repo, path: 'C:\\Work\\Repo' }, selectedPath: 'c:/work/repo/src' },
        [{ ...checkout, path: 'C:\\Work\\Repo' }]
      )
    ).toBe('develop')
  })
})
