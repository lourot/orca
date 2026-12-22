import { useSourceControlScope, useSourceControlState } from '../panel/worktree-scope'
import { useDiffCommentView } from '@/components/diff-comments/use-diff-comment-owner'
import type { AppState } from '@/store/types'
import React from 'react'
import { Check, ChevronDown, Copy, MessageSquare, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import { DiffNotesSendMenu } from '@/components/editor/diff/review/DiffNotesSendMenu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type {
  DiffComment,
  GeneralNote
} from '../../../../../../shared/file-review/diff-comment-types'
import type { PendingDiffCommentsClear } from './diff-comments-clear-dialog-state'
import { DiffCommentsInlineList } from './diff-comments-list'
import { GeneralNotesSection } from './general-notes-section'

export function SourceControlNotesShelf({
  activeWorktreeId,
  diffCommentsForActive,
  generalNotesForActive,
  noteCount,
  generalNoteComposerOpen,
  openGeneralNoteComposer,
  closeGeneralNoteComposer,
  diffCommentsExpanded,
  setDiffCommentsExpanded,
  diffCommentsCopied,
  handleCopyDiffComments,
  setPendingDiffCommentsClear,
  deleteDiffComment,
  handleOpenComment
}: {
  activeWorktreeId: string
  diffCommentsForActive: DiffComment[]
  generalNotesForActive: readonly GeneralNote[]
  /** File notes plus general notes. */
  noteCount: number
  generalNoteComposerOpen: boolean
  openGeneralNoteComposer: () => void
  closeGeneralNoteComposer: () => void
  diffCommentsExpanded: boolean
  setDiffCommentsExpanded: React.Dispatch<React.SetStateAction<boolean>>
  diffCommentsCopied: boolean
  handleCopyDiffComments: () => Promise<void>
  setPendingDiffCommentsClear: React.Dispatch<React.SetStateAction<PendingDiffCommentsClear | null>>
  deleteDiffComment: AppState['deleteDiffComment']
  handleOpenComment: (comment: DiffComment) => void
}): React.JSX.Element {
  const t = useTranslate()
  const scope = useSourceControlScope()
  const placementGroupId = useSourceControlState((s) =>
    scope ? s.activeGroupIdByWorktree[scope.placementWorkspaceId] : undefined
  )
  const { owner } = useDiffCommentView(activeWorktreeId, 'selection')
  return (
    <div className="border-b border-border">
      <div className="flex items-center gap-1 pl-3 pr-2 py-1.5">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs text-muted-foreground hover:text-foreground transition-colors"
          onClick={() => setDiffCommentsExpanded((prev) => !prev)}
          aria-expanded={diffCommentsExpanded}
          title={
            diffCommentsExpanded
              ? t('auto.components.right.sidebar.SourceControl.d13edef890', 'Collapse notes')
              : t('auto.components.right.sidebar.SourceControl.72f2bea3f4', 'Expand notes')
          }
        >
          <MessageSquare className="size-3.5 shrink-0" />
          <span>{t('auto.components.right.sidebar.SourceControl.cc474e0b8c', 'Notes')}</span>
          {noteCount > 0 && (
            <span className="text-[11px] leading-none text-muted-foreground tabular-nums">
              {noteCount}
            </span>
          )}
          <ChevronDown
            className={cn(
              'size-3 shrink-0 transition-transform',
              !diffCommentsExpanded && '-rotate-90'
            )}
          />
        </button>
        <div className="ml-1 flex shrink-0 items-center gap-1.5">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  onClick={openGeneralNoteComposer}
                  aria-label={t('generalNotes.add', 'Add note for the AI')}
                >
                  <Plus className="size-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={6}>
                {t('generalNotes.add', 'Add note for the AI')}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          {/* Why: the only surface listing general notes, so the only one that may send them. */}
          <DiffNotesSendMenu
            owner={owner}
            worktreeId={activeWorktreeId}
            groupId={placementGroupId ?? activeWorktreeId}
            comments={diffCommentsForActive}
            generalNotes={generalNotesForActive}
            triggerClassName="size-6"
          />
          {noteCount > 0 && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    onClick={() => void handleCopyDiffComments()}
                    aria-label={t(
                      'auto.components.right.sidebar.SourceControl.3baf6c77b4',
                      'Copy all notes to clipboard'
                    )}
                  >
                    {diffCommentsCopied ? (
                      <Check className="size-3.5" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" sideOffset={6}>
                  {t('auto.components.right.sidebar.SourceControl.eae2d051af', 'Copy all notes')}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          <DropdownMenu>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      aria-label={t(
                        'auto.components.right.sidebar.SourceControl.2fe2a67580',
                        'More note actions'
                      )}
                    >
                      <MoreHorizontal className="size-3.5" />
                    </button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent side="bottom" sideOffset={6}>
                  {t('auto.components.right.sidebar.SourceControl.2fe2a67580', 'More note actions')}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <DropdownMenuContent align="end" className="min-w-[180px]">
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                disabled={noteCount === 0}
                onSelect={() => {
                  if (!owner || !activeWorktreeId || noteCount === 0) {
                    return
                  }
                  setPendingDiffCommentsClear({
                    kind: 'all',
                    worktreeId: activeWorktreeId,
                    owner,
                    ids: [...generalNotesForActive, ...diffCommentsForActive].map((note) => note.id)
                  })
                }}
              >
                <Trash2 className="size-3.5" />
                {t('auto.components.right.sidebar.SourceControl.1406954883', 'Clear all notes...')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {diffCommentsExpanded && (
        <div className="bg-muted/20">
          <GeneralNotesSection
            owner={owner}
            worktreeId={activeWorktreeId}
            composerOpen={generalNoteComposerOpen}
            onComposerClose={closeGeneralNoteComposer}
          />
          {/* Why: the "hover a line" hint only helps when there are no notes of either kind. */}
          {(diffCommentsForActive.length > 0 || (noteCount === 0 && !generalNoteComposerOpen)) && (
            <DiffCommentsInlineList
              comments={diffCommentsForActive}
              onDelete={(id) => void (owner && deleteDiffComment(owner, id))}
              onOpen={(comment) => handleOpenComment(comment)}
              onClearFile={(filePath) =>
                owner &&
                setPendingDiffCommentsClear({
                  kind: 'file',
                  owner,
                  worktreeId: activeWorktreeId,
                  filePath,
                  ids: diffCommentsForActive
                    .filter((comment) => comment.filePath === filePath)
                    .map((comment) => comment.id)
                })
              }
            />
          )}
        </div>
      )}
    </div>
  )
}
