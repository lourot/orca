import {
  readOwnedDiffComments,
  readOwnedGeneralNotes,
  type DiffCommentOwner
} from './diff-comment-owner'
import type { StateCreator } from 'zustand'
import type { AppState } from '../../types'
import type { GeneralNote } from '../../../../../shared/file-review/diff-comment-types'
import { createNonSecureContextUuid as createBrowserUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { translate } from '@/i18n/i18n'
import { mutateReviewNotes } from './diff-comment-persistence'
import { enqueueGeneralNotesPersist, GENERAL_NOTES } from './general-note-persistence'
import { selectWorktreeGeneralNotesOrEmpty } from './worktree-diff-comments-selector'
import type { GeneralNoteDeliverySnapshot } from './create-diff-comments-slice'

type SliceSet = Parameters<StateCreator<AppState>>[0]

/** The store actions for general notes, review notes not tied to a file. */
export type GeneralNoteActions = {
  getGeneralNotes: (worktreeId: string | null | undefined) => readonly GeneralNote[]
  /** Resolves the saved note, or why it was not saved (e.g. the host predates general notes). */
  addGeneralNote: (
    owner: DiffCommentOwner,
    body: string
  ) => Promise<{ note: GeneralNote } | { error: string }>
  updateGeneralNote: (owner: DiffCommentOwner, noteId: string, body: string) => Promise<boolean>
  /** False when the deletion did not reach the host; the note is back in the list. */
  deleteGeneralNote: (owner: DiffCommentOwner, noteId: string) => Promise<boolean>
}

// Why: best-effort telemetry runs only after the note is on disk, so a throw here must not report a failed save.
export function recordReviewNoteInteraction(get: () => AppState): void {
  try {
    get().recordFeatureInteraction?.('review-notes')
  } catch (err) {
    console.error('Failed to record review-notes interaction:', err)
  }
}

/**
 * Applies one change to a workspace's general notes through the per-workspace save queue.
 * `unchanged` means `mutate` returned null (nothing to write).
 */
export async function commitGeneralNotes(
  set: SliceSet,
  get: () => AppState,
  owner: DiffCommentOwner,
  mutate: (existing: GeneralNote[]) => GeneralNote[] | null
): Promise<'unchanged' | 'saved' | { error: string }> {
  if (!readOwnedDiffComments(get(), owner)) {
    return { error: translate('generalNotes.workspaceGone', 'The workspace is gone.') }
  }
  const result = mutateReviewNotes(set, owner, GENERAL_NOTES, mutate)
  if (!result) {
    return 'unchanged'
  }
  try {
    await enqueueGeneralNotesPersist(set, get, result)
    return 'saved'
  } catch (err) {
    console.error('Failed to persist general notes:', err)
    return { error: err instanceof Error ? err.message : String(err) }
  }
}

export async function clearDeliveredGeneralNotes(
  set: SliceSet,
  get: () => AppState,
  owner: DiffCommentOwner,
  snapshots: readonly GeneralNoteDeliverySnapshot[]
): Promise<boolean> {
  if (snapshots.length === 0) {
    return true
  }
  const bodiesById = new Map(snapshots.map((note) => [note.id, note.body]))
  const outcome = await commitGeneralNotes(set, get, owner, (existing) => {
    // Why: delivery is async; a note edited after its snapshot was sent is a fresh pending note.
    const next = existing.filter((note) => bodiesById.get(note.id) !== note.body)
    return next.length === existing.length ? null : next
  })
  if (outcome === 'saved') {
    recordReviewNoteInteraction(get)
  }
  return typeof outcome === 'string'
}

/** Builds the general-note actions over the same save queue as diff comments. */
export function createGeneralNoteActions(set: SliceSet, get: () => AppState): GeneralNoteActions {
  return {
    getGeneralNotes: (worktreeId) => selectWorktreeGeneralNotesOrEmpty(get(), worktreeId),

    addGeneralNote: async (owner, body) => {
      const trimmed = body.trim()
      if (!trimmed) {
        return { error: translate('generalNotes.empty', 'The note is empty.') }
      }
      const note: GeneralNote = {
        id: createBrowserUuid(),
        worktreeId: owner.worktreeId,
        body: trimmed,
        createdAt: Date.now()
      }
      const outcome = await commitGeneralNotes(set, get, owner, (existing) => [...existing, note])
      if (outcome !== 'saved') {
        return typeof outcome === 'object'
          ? outcome
          : { error: translate('generalNotes.workspaceGone', 'The workspace is gone.') }
      }
      recordReviewNoteInteraction(get)
      return { note }
    },

    updateGeneralNote: async (owner, noteId, body) => {
      const trimmed = body.trim()
      if (!trimmed) {
        return false
      }
      const existing = readOwnedGeneralNotes(get(), owner) ?? []
      if (!existing.some((note) => note.id === noteId)) {
        return false
      }
      const outcome = await commitGeneralNotes(set, get, owner, (current) => {
        const idx = current.findIndex((note) => note.id === noteId)
        if (idx === -1 || current[idx].body === trimmed) {
          return null
        }
        const next = current.slice()
        next[idx] = { ...current[idx], body: trimmed, updatedAt: Date.now(), sentAt: undefined }
        return next
      })
      return typeof outcome === 'string'
    },

    deleteGeneralNote: async (owner, noteId) => {
      const outcome = await commitGeneralNotes(set, get, owner, (existing) => {
        const next = existing.filter((note) => note.id !== noteId)
        return next.length === existing.length ? null : next
      })
      return typeof outcome === 'string'
    }
  }
}
