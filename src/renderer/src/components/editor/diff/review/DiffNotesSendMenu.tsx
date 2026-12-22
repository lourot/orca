import { useAppStore } from '@/store'
import { useAppStateValue } from '@/store/retained-views/app-state-view'
import type { DiffCommentOwner } from '@/store/slices/diff-comments/diff-comment-owner'
import React, { useCallback, useMemo } from 'react'
import {
  isGeneralNote,
  type DiffComment,
  type GeneralNote,
  type ReviewNote
} from '../../../../../../shared/file-review/diff-comment-types'
import {
  formatDiffComments,
  formatReviewNotes
} from '../../../../../../shared/file-review/diff-comments-format'
import { NotesSendMenu, type NotesSendMenuScope } from '../../review-note-delivery/NotesSendMenu'
import type { SendNotesButtonSize } from '../../review-note-delivery/SendNotesButton'
import {
  copyNotesText,
  diffNotesClearRequest,
  type NotesClearRequest,
  NotesMenuCopyClearItems,
  useClearNotesConfirm
} from '../../review-note-delivery/notes-copy-clear'
import { useTranslate } from '@/i18n/use-translate'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'

// Expire unconsumed keyboard requests so navigating away cannot reopen the menu on a later mount.
const OPEN_REQUEST_TTL_MS = 5000
const NO_GENERAL_NOTES: readonly GeneralNote[] = Object.freeze([])

export function DiffNotesSendMenu({
  owner,
  worktreeId,
  groupId,
  comments,
  generalNotes = NO_GENERAL_NOTES,
  filePath,
  showFileScope = false,
  triggerClassName,
  iconClassName = 'size-3.5',
  align = 'end',
  batch,
  requestClear,
  openRequestTabId
}: {
  /** The copy `comments` were read from, so delivered notes clear there. */
  owner: DiffCommentOwner | null
  worktreeId: string
  groupId: string
  comments: readonly DiffComment[]
  // Why a prop: only a surface that lists general notes may send them, since delivery deletes them.
  generalNotes?: readonly GeneralNote[]
  filePath?: string
  showFileScope?: boolean
  triggerClassName?: string
  iconClassName?: string
  align?: 'start' | 'center' | 'end'
  /** The shared "Send N notes" button, with Copy and Clear for the file (or all notes) in its menu. */
  batch?: { size?: SendNotesButtonSize; flush?: boolean }
  requestClear?: (request: NotesClearRequest) => void
  openRequestTabId?: string
}): React.JSX.Element {
  const t = useTranslate()
  const languageRevision = useUiLanguageRevision()
  const openRequest = useAppStateValue((s) =>
    openRequestTabId && s.diffNotesSendMenuOpenRequest?.tabId === openRequestTabId
      ? s.diffNotesSendMenuOpenRequest
      : null
  )
  // Enforce TTL when opening commits in NotesSendMenu; render-time clocks are stale or require polling.
  const claimOpenRequest = useCallback(
    () =>
      Boolean(
        openRequest && useAppStore.getState().consumeDiffNotesSendMenuOpenRequest(openRequest)
      ),
    [openRequest]
  )
  const unsentNotes = useMemo<ReviewNote[]>(
    () => [...generalNotes, ...comments].filter((note) => !note.sentAt),
    [comments, generalNotes]
  )
  const fileNotes = useMemo(
    () => (filePath ? comments.filter((comment) => comment.filePath === filePath) : []),
    [comments, filePath]
  )
  const unsentFileNotes = useMemo(() => fileNotes.filter((comment) => !comment.sentAt), [fileNotes])
  const canSendFileScope = showFileScope && Boolean(filePath)
  const scopes = useMemo<NotesSendMenuScope<ReviewNote>[]>(() => {
    const allNotesScope: NotesSendMenuScope<ReviewNote> = {
      id: 'all',
      label: t('auto.components.editor.DiffNotesSendMenu.8b87612461', 'All unsent notes'),
      notes: unsentNotes,
      formatPrompt: formatReviewNotes
    }
    if (!canSendFileScope) {
      return [allNotesScope]
    }
    return [
      {
        id: 'file',
        label: t('auto.components.editor.DiffNotesSendMenu.f1aa04b5cf', 'This file'),
        notes: unsentFileNotes,
        formatPrompt: (notes: readonly ReviewNote[]) =>
          formatDiffComments(notes.filter((note): note is DiffComment => !isGeneralNote(note)))
      },
      allNotesScope
    ]
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- translate() reads the UI language implicitly.
  }, [canSendFileScope, unsentFileNotes, unsentNotes, languageRevision, t])

  const clearConfirm = useClearNotesConfirm()
  const requestedNotes = canSendFileScope ? fileNotes : comments
  const menuFooter =
    batch && owner ? (
      <NotesMenuCopyClearItems
        onCopy={() => void copyNotesText(formatDiffComments(requestedNotes))}
        onClear={() =>
          (requestClear ?? clearConfirm.requestClear)(
            diffNotesClearRequest(owner, requestedNotes, canSendFileScope ? filePath : undefined)
          )
        }
      />
    ) : null

  return (
    <>
      <NotesSendMenu
        owner={owner}
        worktreeId={worktreeId}
        groupId={groupId}
        modeIdParts={[
          'diff-notes',
          worktreeId,
          groupId,
          filePath ?? 'all',
          ...(openRequestTabId ? [openRequestTabId] : [])
        ]}
        scopes={scopes}
        // File menus must not broaden delivery before the user enters All unsent notes.
        defaultScopeId={canSendFileScope ? 'file' : 'all'}
        triggerClassName={triggerClassName}
        iconClassName={iconClassName}
        align={align}
        batchTrigger={batch}
        menuFooter={menuFooter}
        openRequestNonce={openRequest?.nonce}
        openRequestExpiresAt={openRequest ? openRequest.issuedAt + OPEN_REQUEST_TTL_MS : null}
        onClaimOpenRequest={claimOpenRequest}
        onDelivered={(notes) =>
          void (owner && useAppStore.getState().clearDeliveredDiffComments(owner, notes))
        }
      />
      {batch && !requestClear ? clearConfirm.dialog : null}
    </>
  )
}
