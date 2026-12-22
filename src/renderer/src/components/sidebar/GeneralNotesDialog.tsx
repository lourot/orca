import React, { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DiffNotesSendMenu } from '@/components/editor/diff/review/DiffNotesSendMenu'
import { GeneralNotesSection } from '@/components/right-sidebar/source-control/notes/general-notes-section'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import {
  readOwnedGeneralNotes,
  type DiffCommentOwner
} from '@/store/slices/diff-comments/diff-comment-owner'
import { parseHostAuthorityKey } from '../../../../shared/execution-host/host-authority'
import { parseExecutionHostId } from '../../../../shared/execution-host/execution-host'

const NO_FILE_NOTES = Object.freeze([])

/**
 * The workspace card's "Add note for the AI…" dialog: a workspace's general notes, a composer and
 * Send notes. The only general-notes surface for folder workspaces, which have no Source Control.
 */
export default function GeneralNotesDialog(): React.JSX.Element {
  const modalData = useAppStore((s) => s.modalData)
  const closeModal = useAppStore((s) => s.closeModal)
  const worktreeId = typeof modalData.worktreeId === 'string' ? modalData.worktreeId : ''
  const [composerOpen, setComposerOpen] = useState(true)
  const [owner] = useState<DiffCommentOwner | null>(() => {
    const folderHost =
      typeof modalData.noteFolderHost === 'string'
        ? parseExecutionHostId(modalData.noteFolderHost)
        : null
    if (folderHost) {
      return {
        kind: 'folder',
        worktreeId,
        executionHostId: folderHost.id,
        runtimeEnvironmentId:
          typeof modalData.noteFolderRuntime === 'string' ? modalData.noteFolderRuntime : null
      }
    }
    const authority = parseHostAuthorityKey(
      typeof modalData.noteOwnerAuthority === 'string' ? modalData.noteOwnerAuthority : null
    )
    return authority ? { kind: 'worktree', worktreeId, authority } : null
  })
  const generalNotes =
    useAppStore((s) => (owner ? readOwnedGeneralNotes(s, owner) : undefined)) ?? NO_FILE_NOTES

  return (
    <Dialog open={Boolean(worktreeId)} onOpenChange={(open) => !open && closeModal()}>
      <DialogContent className="max-h-[calc(100vh-3rem)] sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{translate('generalNotes.dialogTitle', 'Notes for the AI')}</DialogTitle>
          <DialogDescription>
            {translate(
              'generalNotes.dialogDescription',
              'Todos for this workspace, not tied to a file. Send them to an agent when ready.'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-3 min-h-0 overflow-y-auto scrollbar-sleek">
          <GeneralNotesSection
            owner={owner}
            worktreeId={worktreeId}
            composerOpen={composerOpen}
            onComposerClose={() => setComposerOpen(false)}
            showEmptyHint
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setComposerOpen(true)}
            disabled={composerOpen}
          >
            <Plus className="size-3.5" />
            {translate('generalNotes.addAnother', 'Add note')}
          </Button>
          <DiffNotesSendMenu
            owner={owner}
            worktreeId={worktreeId}
            groupId={worktreeId}
            comments={NO_FILE_NOTES}
            generalNotes={generalNotes}
            batch={{}}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
