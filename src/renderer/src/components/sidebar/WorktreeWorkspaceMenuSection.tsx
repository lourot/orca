import { DropdownMenuItem, DropdownMenuLabel } from '@/components/ui/dropdown-menu'
import { GitMerge, MessageSquarePlus, Pencil } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type { WorktreeContextMenuModel } from './workspace-actions/context-menu/use-worktree-context-menu-model'
import { WorktreeStatusMenuItems } from './workspace-status/presentation/WorktreeStatusMenuItems'
import { WorktreeTagsMenuItems } from './WorktreeTagsMenuItems'
import { WorktreeWslHostStartMenuItem } from './workspace-card/host/WorktreeWslHostStartMenuItem'

/** The context menu's "Workspace" section: update details, add a general note, move status, tag. */
export function WorktreeWorkspaceMenuSection({
  model
}: {
  model: WorktreeContextMenuModel
}): React.JSX.Element {
  const { isMultiContext, isDeleting } = model
  return (
    <>
      <DropdownMenuLabel>
        {translate('auto.components.sidebar.WorktreeContextMenu.workspaceSection', 'Workspace')}
      </DropdownMenuLabel>
      {!isMultiContext && <WorktreeWslHostStartMenuItem worktreeId={model.worktree.id} />}
      {!isMultiContext && (
        <>
          <DropdownMenuItem onSelect={model.handleRename} disabled={isDeleting}>
            <Pencil className="size-3.5" />
            {translate('auto.components.sidebar.WorktreeContextMenu.439fa94d53', 'Update')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={model.handleAddGeneralNote} disabled={isDeleting}>
            <MessageSquarePlus className="size-3.5" />
            {translate('generalNotes.addEllipsis', 'Add note for the AI…')}
          </DropdownMenuItem>
          {model.reintegration.available && (
            <DropdownMenuItem
              onSelect={() => model.reintegration.setConfirmation(model.reintegration.available)}
            >
              <GitMerge className="size-3.5" />
              {translate('worktreeReintegration.menu', 'Rebase and merge into parent…')}
            </DropdownMenuItem>
          )}
        </>
      )}
      <WorktreeStatusMenuItems
        contextWorkspaceStatus={model.contextWorkspaceStatus}
        deletingContext={model.deletingContext}
        isMultiContext={isMultiContext}
        onAssignWorkspaceStatus={model.handleAssignWorkspaceStatus}
        workspaceStatuses={model.workspaceStatuses}
      />
      <WorktreeTagsMenuItems
        contextWorktrees={model.activeContextWorktrees}
        disabled={model.deletingContext}
      />
    </>
  )
}
