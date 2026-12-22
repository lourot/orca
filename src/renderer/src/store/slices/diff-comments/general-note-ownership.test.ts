import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GeneralNote } from '../../../../../shared/file-review/diff-comment-types'
import { SELF_LOCAL_AUTHORITY } from '../../../../../shared/execution-host/host-authority'
import type { Worktree } from '../../../../../shared/worktree/types'
import { readOwnedGeneralNotes, type DiffCommentOwner } from './diff-comment-owner'
import { createTestStore } from '../../testing/app-store-test-fixture'
import { TEST_REPO } from '../../repos/repo.test-fixture'
import { makeWorktree } from '../worktrees/worktree.test-fixture'

vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }))

const updateMeta = vi.fn()
vi.stubGlobal('window', { api: { worktrees: { updateMeta }, ui: { set: vi.fn() } } })

const WT = `${TEST_REPO.id}::/workspace/feature`
const LOCAL: DiffCommentOwner = {
  kind: 'worktree',
  worktreeId: WT,
  authority: SELF_LOCAL_AUTHORITY
}
const SSH: DiffCommentOwner = {
  kind: 'worktree',
  worktreeId: WT,
  authority: { endpoint: { kind: 'self' }, at: 'ssh:box' }
}

function general(body = 'Original'): GeneralNote {
  return { id: 'same-id', worktreeId: WT, body, createdAt: 1 }
}

function createTwins() {
  const store = createTestStore()
  store.setState({
    repos: [
      { ...TEST_REPO, executionHostId: 'local' },
      { ...TEST_REPO, connectionId: 'box', executionHostId: 'ssh:box' }
    ],
    activeWorktreeId: WT,
    activeWorkspaceExecutionHostId: 'local',
    worktreesByRepo: {
      [TEST_REPO.id]: (['local', 'ssh:box'] as const).map((hostId) =>
        makeWorktree({
          id: WT,
          repoId: TEST_REPO.id,
          path: '/workspace/feature',
          hostId,
          generalNotes: [general()]
        })
      )
    }
  })
  return store
}

beforeEach(() => {
  updateMeta.mockReset().mockResolvedValue({})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('general-note ownership', () => {
  it('saves to the captured copy after the selected host changes', async () => {
    const store = createTwins()
    const saved = await store.getState().addGeneralNote(SSH, 'New SSH note')
    expect(saved).toHaveProperty('note')
    expect(readOwnedGeneralNotes(store.getState(), SSH)?.map((note) => note.body)).toEqual([
      'Original',
      'New SSH note'
    ])
    expect(readOwnedGeneralNotes(store.getState(), LOCAL)?.map((note) => note.body)).toEqual([
      'Original'
    ])
    expect(updateMeta).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        executionHostId: 'ssh:box',
        updates: { generalNotes: expect.any(Array) }
      })
    )
  })

  it('refuses a queued save after its copy disappears', async () => {
    const store = createTwins()
    const saving = store.getState().addGeneralNote(SSH, 'Must stay on SSH')
    store.setState((state) => ({
      worktreesByRepo: {
        [TEST_REPO.id]: state.worktreesByRepo[TEST_REPO.id].filter((row) => row.hostId === 'local')
      }
    }))
    expect(await saving).toHaveProperty('error')
    expect(updateMeta).not.toHaveBeenCalled()
    expect(readOwnedGeneralNotes(store.getState(), LOCAL)).toEqual([general()])
  })

  it('keeps the general-note write when a simultaneous file-note save rolls back', async () => {
    const store = createTwins()
    updateMeta.mockImplementation(async ({ updates }: { updates: Partial<Worktree> }) => {
      if (updates.diffComments) {
        throw new Error('file-note write failed')
      }
      return {}
    })
    const file = store.getState().addDiffComment(SSH, {
      worktreeId: WT,
      filePath: 'a.ts',
      lineNumber: 1,
      side: 'modified',
      body: 'File note'
    })
    const workspace = store.getState().addGeneralNote(SSH, 'General note')
    expect(await file).toBeNull()
    expect(await workspace).toHaveProperty('note')
    expect(
      store.getState().worktreesByRepo[TEST_REPO.id].find((row) => row.hostId === 'ssh:box')
        ?.diffComments
    ).toBeUndefined()
    expect(readOwnedGeneralNotes(store.getState(), SSH)?.map((note) => note.body)).toEqual([
      'Original',
      'General note'
    ])
  })

  it('clears only the delivered revision on its captured host', async () => {
    const store = createTwins()
    expect(await store.getState().clearDeliveredDiffComments(SSH, [general()])).toBe(true)
    expect(readOwnedGeneralNotes(store.getState(), SSH)).toEqual([])
    expect(readOwnedGeneralNotes(store.getState(), LOCAL)).toEqual([general()])
    expect(await store.getState().clearDeliveredDiffComments(LOCAL, [general('Older body')])).toBe(
      true
    )
    expect(readOwnedGeneralNotes(store.getState(), LOCAL)).toEqual([general()])
  })

  it('refuses edits and deletions after the captured copy is removed', async () => {
    const store = createTwins()
    store.setState((state) => ({
      worktreesByRepo: {
        [TEST_REPO.id]: state.worktreesByRepo[TEST_REPO.id].filter((row) => row.hostId === 'local')
      }
    }))
    expect(await store.getState().updateGeneralNote(SSH, 'same-id', 'Changed')).toBe(false)
    expect(await store.getState().deleteGeneralNote(SSH, 'same-id')).toBe(false)
    expect(await store.getState().clearDeliveredDiffComments(SSH, [general()])).toBe(false)
    expect(updateMeta).not.toHaveBeenCalled()
    expect(readOwnedGeneralNotes(store.getState(), LOCAL)).toEqual([general()])
  })
})
