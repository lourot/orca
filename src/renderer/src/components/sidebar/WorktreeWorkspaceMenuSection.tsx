import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { GitMerge, MessageSquarePlus } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type { WorktreeContextMenuModel } from './workspace-actions/context-menu/use-worktree-context-menu-model'
import { WorktreeTagsMenuItems } from './WorktreeTagsMenuItems'

/** The context menu's fork-owned workspace items: add a general note, reintegrate, tag. */
export function WorktreeWorkspaceMenuSection({
  model
}: {
  model: WorktreeContextMenuModel
}): React.JSX.Element {
  const t = useTranslate()
  const { isMultiContext, isDeleting } = model
  return (
    <>
      {!isMultiContext && (
        <>
          <DropdownMenuItem onSelect={model.handleAddGeneralNote} disabled={isDeleting}>
            <MessageSquarePlus className="size-3.5" />
            {t('generalNotes.addEllipsis', 'Add note for the AI…')}
          </DropdownMenuItem>
          {model.reintegration.available && (
            <DropdownMenuItem
              onSelect={() => model.reintegration.setConfirmation(model.reintegration.available)}
            >
              <GitMerge className="size-3.5" />
              {t('worktreeReintegration.menu', 'Rebase and merge into parent…')}
            </DropdownMenuItem>
          )}
        </>
      )}
      <WorktreeTagsMenuItems
        contextWorktrees={model.activeContextWorktrees}
        disabled={model.deletingContext}
      />
    </>
  )
}
