import React, { useCallback, useState } from 'react'
import { Check, Copy, Trash } from 'lucide-react'
import { toast } from 'sonner'
import {
  DiffCommentDraftCard,
  type DiffCommentDraftCardProps
} from '@/components/diff-comments/DiffCommentDraftCard'
import { translate } from '@/i18n/i18n'
import { formatReviewNote } from '../../../../../../shared/file-review/diff-comments-format'
import { useAppStore } from '@/store'
import {
  readOwnedGeneralNotes,
  type DiffCommentOwner
} from '@/store/slices/diff-comments/diff-comment-owner'
import type { GeneralNote } from '../../../../../../shared/file-review/diff-comment-types'
import { useCopyFeedbackState } from './copy-feedback'

const EMPTY_NOTES: readonly GeneralNote[] = Object.freeze([])

/** Keep the draft's original copy when the sidebar switches between hosts of the same workspace. */
function GeneralNoteDraftCard({
  owner,
  onSubmit,
  ...props
}: Omit<DiffCommentDraftCardProps, 'onSubmit'> & {
  owner: DiffCommentOwner | null
  onSubmit: (owner: DiffCommentOwner | null, body: string) => Promise<boolean>
}): React.JSX.Element {
  const [capturedOwner] = useState(owner)
  return <DiffCommentDraftCard {...props} onSubmit={(body) => onSubmit(capturedOwner, body)} />
}

/**
 * A workspace's general notes (review notes not tied to a file): an optional composer, then one
 * row per note that copies, deletes, or opens an inline editor on click.
 */
export function GeneralNotesSection({
  owner,
  composerOpen,
  onComposerClose,
  showEmptyHint = false
}: {
  owner: DiffCommentOwner | null
  worktreeId: string
  composerOpen: boolean
  onComposerClose: () => void
  showEmptyHint?: boolean
}): React.JSX.Element | null {
  const notes =
    useAppStore((s) => (owner ? readOwnedGeneralNotes(s, owner) : undefined)) ?? EMPTY_NOTES
  const addGeneralNote = useAppStore((s) => s.addGeneralNote)
  const updateGeneralNote = useAppStore((s) => s.updateGeneralNote)
  const deleteGeneralNote = useAppStore((s) => s.deleteGeneralNote)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [copiedId, showCopiedId] = useCopyFeedbackState<string | null>(null)

  const handleAdd = useCallback(
    async (draftOwner: DiffCommentOwner | null, body: string): Promise<boolean> => {
      if (!draftOwner) {
        return false
      }
      const added = await addGeneralNote(draftOwner, body)
      if ('error' in added) {
        toast.error(translate('generalNotes.saveFailed', 'Failed to save note'), {
          description: added.error
        })
        return false
      }
      onComposerClose()
      return true
    },
    [addGeneralNote, onComposerClose]
  )

  const handleCopy = useCallback(
    async (note: GeneralNote): Promise<void> => {
      try {
        await window.api.ui.writeClipboardText(formatReviewNote(note))
        showCopiedId(note.id)
      } catch {
        // Why: swallow — clipboard write can fail when the window isn't focused.
      }
    },
    [showCopiedId]
  )

  if (notes.length === 0 && !composerOpen && !showEmptyHint) {
    return null
  }

  return (
    <div className="px-3 py-1.5">
      <div className="text-[10px] font-medium text-muted-foreground">
        {translate('generalNotes.groupLabel', 'General')}
      </div>
      {composerOpen ? (
        <div className="mt-1">
          <GeneralNoteDraftCard owner={owner} onCancel={onComposerClose} onSubmit={handleAdd} />
        </div>
      ) : null}
      {notes.length === 0 && !composerOpen ? (
        <div className="mt-1 text-[11px] text-muted-foreground">
          {translate(
            'generalNotes.emptyHint',
            'Notes here are not tied to a file. They go out with Send notes.'
          )}
        </div>
      ) : null}
      <ul className="mt-1 space-y-1">
        {notes.map((note) =>
          editingId === note.id ? (
            <li key={note.id}>
              <GeneralNoteDraftCard
                owner={owner}
                initialBody={note.body}
                submitLabel={translate('generalNotes.save', 'Save')}
                submittingLabel={translate('generalNotes.saving', 'Saving...')}
                onCancel={() => setEditingId(null)}
                onSubmit={async (draftOwner, body) => {
                  const saved = draftOwner
                    ? await updateGeneralNote(draftOwner, note.id, body)
                    : false
                  if (saved) {
                    setEditingId(null)
                  } else {
                    toast.error(translate('generalNotes.saveFailed', 'Failed to save note'))
                  }
                  return saved
                }}
              />
            </li>
          ) : (
            <li
              key={note.id}
              className="group flex items-center gap-1.5 rounded px-1 py-0.5 hover:bg-accent/40"
            >
              <button
                type="button"
                // Why: single inner target keeps copy/delete as siblings, not nested interactive elements.
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded text-left"
                onClick={() => setEditingId(note.id)}
                title={translate('generalNotes.edit', 'Edit note')}
              >
                {note.sentAt ? (
                  <span className="shrink-0 rounded bg-muted/70 px-1 py-0.5 text-[10px] leading-none text-muted-foreground">
                    {translate('auto.components.right.sidebar.SourceControl.655633c08a', 'Sent')}
                  </span>
                ) : null}
                <span className="block min-w-0 flex-1 whitespace-pre-wrap break-words text-[11px] leading-snug text-foreground">
                  {note.body}
                </span>
              </button>
              <button
                type="button"
                className="shrink-0 rounded p-0.5 text-muted-foreground can-hover:opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                onClick={() => void handleCopy(note)}
                title={translate(
                  'auto.components.right.sidebar.SourceControl.1623bf4e19',
                  'Copy note'
                )}
                aria-label={translate(
                  'auto.components.right.sidebar.SourceControl.1623bf4e19',
                  'Copy note'
                )}
              >
                {copiedId === note.id ? <Check className="size-3" /> : <Copy className="size-3" />}
              </button>
              <button
                type="button"
                className="shrink-0 rounded p-0.5 text-muted-foreground can-hover:opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"
                onClick={() =>
                  void (owner ? deleteGeneralNote(owner, note.id) : Promise.resolve(false)).then(
                    (deleted) => {
                      if (!deleted) {
                        toast.error(translate('generalNotes.deleteFailed', 'Failed to delete note'))
                      }
                    }
                  )
                }
                title={translate(
                  'auto.components.right.sidebar.SourceControl.b656381c18',
                  'Delete note'
                )}
                aria-label={translate(
                  'auto.components.right.sidebar.SourceControl.b656381c18',
                  'Delete note'
                )}
              >
                <Trash className="size-3" />
              </button>
            </li>
          )
        )}
      </ul>
    </div>
  )
}
