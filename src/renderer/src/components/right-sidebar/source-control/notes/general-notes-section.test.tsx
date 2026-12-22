// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DiffCommentOwner } from '@/store/slices/diff-comments/diff-comment-owner'
import { GeneralNotesSection } from './general-notes-section'

const mocks = vi.hoisted(() => ({ add: vi.fn(), update: vi.fn(), remove: vi.fn() }))
vi.mock('@/store', () => ({
  useAppStore: (select: (state: unknown) => unknown) =>
    select({
      addGeneralNote: mocks.add,
      updateGeneralNote: mocks.update,
      deleteGeneralNote: mocks.remove
    })
}))
vi.mock('@/store/slices/diff-comments/diff-comment-owner', () => ({
  readOwnedGeneralNotes: () => [
    { id: 'same-id', worktreeId: 'wt-1', body: 'Original', createdAt: 1 }
  ]
}))

const LOCAL: DiffCommentOwner = {
  kind: 'worktree',
  worktreeId: 'wt-1',
  authority: { endpoint: { kind: 'self' }, at: 'local' }
}
const SSH: DiffCommentOwner = { ...LOCAL, authority: { endpoint: { kind: 'self' }, at: 'ssh:box' } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.add.mockResolvedValue({ note: { id: 'new' } })
  mocks.update.mockResolvedValue(true)
})
afterEach(cleanup)

describe('general-note drafts', () => {
  it.each(['add', 'edit'] as const)(
    'keeps the captured owner for %s after switching host copies',
    async (mode) => {
      const view = (owner: DiffCommentOwner) => (
        <GeneralNotesSection
          owner={owner}
          worktreeId="wt-1"
          composerOpen={mode === 'add'}
          onComposerClose={vi.fn()}
        />
      )
      const { rerender } = render(view(LOCAL))
      if (mode === 'edit') {
        fireEvent.click(screen.getByRole('button', { name: 'Original' }))
      }
      fireEvent.change(
        within(screen.getByRole('region', { name: 'General note' })).getByRole('textbox'),
        { target: { value: 'Captured draft' } }
      )
      rerender(view(SSH))
      fireEvent.click(screen.getByRole('button', { name: mode === 'add' ? 'Add note' : 'Save' }))
      await waitFor(() => expect(mode === 'add' ? mocks.add : mocks.update).toHaveBeenCalled())
      if (mode === 'add') {
        expect(mocks.add).toHaveBeenCalledWith(LOCAL, 'Captured draft')
      } else {
        expect(mocks.update).toHaveBeenCalledWith(LOCAL, 'same-id', 'Captured draft')
      }
    }
  )
})
