import { ProjectGroupNameDialog } from '../../worktree-list/rows/ProjectGroupNameDialog'
import { WorktreeParentPickerPopover } from '../parenting/WorktreeParentPickerPopover'
import { translate } from '@/i18n/i18n'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import type { WorktreeContextMenuModel } from './use-worktree-context-menu-model'

export function WorktreeContextMenuOverlays({ model }: { model: WorktreeContextMenuModel }) {
  const { confirmation, setConfirmation, confirm } = model.reintegration
  return (
    <>
      <Dialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmation(null)
          }
        }}
      >
        {confirmation && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {translate('worktreeReintegration.title', 'Rebase and merge into parent')}
              </DialogTitle>
              <DialogDescription>
                {translate(
                  'worktreeReintegration.description',
                  'Orca will rebase {{child}} onto {{parent}}, then fast-forward {{parent}} to the child’s new tip. Rebasing can rewrite commits on {{child}}.',
                  {
                    child: confirmation.child.ref.slice('refs/heads/'.length),
                    parent: confirmation.parent.ref.slice('refs/heads/'.length)
                  }
                )}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setConfirmation(null)}>
                {translate('worktreeReintegration.cancel', 'Cancel')}
              </Button>
              <Button onClick={() => void confirm()}>
                {translate('worktreeReintegration.confirm', 'Rebase and merge')}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
      <ProjectGroupNameDialog
        open={model.createGroupDialogOpen}
        title={translate(
          'auto.components.sidebar.WorktreeContextMenu.6664418e98',
          'New Project Group'
        )}
        description={translate(
          'auto.components.sidebar.WorktreeContextMenu.c39c37676a',
          'Create a group and move this project into it.'
        )}
        initialName={
          model.repo
            ? translate(
                'auto.components.sidebar.ProjectGroupNameDialog.defaultGroupName',
                '{{name}} group',
                { name: model.repo.displayName }
              )
            : ''
        }
        confirmLabel={translate('auto.components.sidebar.ProjectGroupNameDialog.create', 'Create')}
        onOpenChange={model.handleCreateGroupDialogOpenChange}
        onSubmit={model.handleSubmitNewProjectGroup}
      />
      {model.parentPicker ? (
        <WorktreeParentPickerPopover
          open={model.parentPickerOpen}
          childWorktreeId={model.parentPicker.childWorktreeId}
          anchorElement={model.parentPicker.anchorElement}
          onOpenChange={model.handleParentPickerOpenChange}
        />
      ) : null}
    </>
  )
}
