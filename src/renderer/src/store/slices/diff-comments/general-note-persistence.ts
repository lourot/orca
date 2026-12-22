import type { StateCreator } from 'zustand'
import type { AppState } from '../../types'
import type { GeneralNote } from '../../../../../shared/file-review/diff-comment-types'
import { findCopyRows, GENERAL_NOTE_KIND } from './worktree-diff-comments-selector'
import { diffCommentOwnerKey, findOwnedFolder } from './diff-comment-owner'
import { writeGeneralNotesToHost } from './diff-comment-host-write'
import { normalizeGeneralNote } from './review-note-normalize'
import {
  enqueueDiffCommentHostWrite,
  rollbackReviewNotes,
  type ReviewNoteMutation
} from './diff-comment-persistence'

// Why: general notes are written whole; the last list that reached the host is each copy's rollback floor.
const generalNoteFloorByOwner = new Map<string, GeneralNote[] | undefined>()
const generalNoteChainNextByOwner = new Map<string, GeneralNote[]>()

export const GENERAL_NOTES = GENERAL_NOTE_KIND

/** Persists a general-note change through the copy's diff-comment queue, rolling back on failure. */
export function enqueueGeneralNotesPersist(
  set: Parameters<StateCreator<AppState>>[0],
  get: () => AppState,
  mutation: ReviewNoteMutation<GeneralNote>
): Promise<void> {
  const { owner } = mutation
  const floorKey = diffCommentOwnerKey(owner)
  // Why: a hydration or refresh between mutations breaks the chain, so what it installed is the new floor.
  if (generalNoteChainNextByOwner.get(floorKey) !== mutation.previous) {
    generalNoteFloorByOwner.set(floorKey, mutation.previous)
  }
  generalNoteChainNextByOwner.set(floorKey, mutation.next)
  return enqueueDiffCommentHostWrite(owner, async () => {
    let stateList: GeneralNote[] | undefined
    try {
      if (owner.kind === 'folder') {
        const folder = findOwnedFolder(get(), owner)
        if (!folder) {
          throw new Error('The workspace copy is gone; general notes were not saved.')
        }
        stateList = folder.generalNotes
      } else {
        const rows = findCopyRows(get(), owner.worktreeId, owner.authority)
        if (rows.length === 0) {
          throw new Error('The workspace copy is gone; general notes were not saved.')
        }
        stateList = rows.at(-1)?.generalNotes
      }
      await writeGeneralNotesToHost(owner, (stateList ?? []).map(normalizeGeneralNote))
    } catch (err) {
      rollbackReviewNotes(
        set,
        owner.worktreeId,
        GENERAL_NOTE_KIND,
        generalNoteFloorByOwner.get(floorKey),
        owner,
        mutation.next
      )
      throw err
    }
    if (generalNoteChainNextByOwner.get(floorKey) === mutation.next) {
      generalNoteFloorByOwner.delete(floorKey)
      generalNoteChainNextByOwner.delete(floorKey)
    } else {
      generalNoteFloorByOwner.set(floorKey, stateList)
    }
  })
}
