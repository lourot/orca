import React from 'react'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useLatchedOpen } from '@/app-shell/root-surfaces/use-latched-open'
import { useTranslate } from '@/i18n/use-translate'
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

const LazyProjectGroupNameDialog = lazyWithRetry(
  () =>
    import('../../worktree-list/rows/ProjectGroupNameDialog').then((module) => ({
      default: module.ProjectGroupNameDialog
    })),
  { reloadKey: 'worktree-context-menu-project-group-name-dialog' }
)

const LazyWorktreeParentPickerPopover = lazyWithRetry(
  () =>
    import('../parenting/WorktreeParentPickerPopover').then((module) => ({
      default: module.WorktreeParentPickerPopover
    })),
  { reloadKey: 'worktree-parent-picker-popover' }
)

export function WorktreeContextMenuOverlays({ model }: { model: WorktreeContextMenuModel }) {
  const t = useTranslate()
  const { confirmation, setConfirmation, confirm } = model.reintegration
  const hasOpenedCreateGroupDialog = useLatchedOpen(model.createGroupDialogOpen)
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
                {t('worktreeReintegration.title', 'Rebase and merge into parent')}
              </DialogTitle>
              <DialogDescription>
                {t(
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
                {t('worktreeReintegration.cancel', 'Cancel')}
              </Button>
              <Button onClick={() => void confirm()}>
                {t('worktreeReintegration.confirm', 'Rebase and merge')}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
      {hasOpenedCreateGroupDialog ? (
        <React.Suspense fallback={null}>
          <LazyProjectGroupNameDialog
            open={model.createGroupDialogOpen}
            title={t('auto.components.sidebar.WorktreeContextMenu.6664418e98', 'New Project Group')}
            description={t(
              'auto.components.sidebar.WorktreeContextMenu.c39c37676a',
              'Create a group and move this project into it.'
            )}
            initialName={
              model.repo
                ? t(
                    'auto.components.sidebar.ProjectGroupNameDialog.defaultGroupName',
                    '{{name}} group',
                    { name: model.repo.displayName }
                  )
                : ''
            }
            confirmLabel={t('auto.components.sidebar.ProjectGroupNameDialog.create', 'Create')}
            onOpenChange={model.handleCreateGroupDialogOpenChange}
            onSubmit={model.handleSubmitNewProjectGroup}
          />
        </React.Suspense>
      ) : null}
      {model.parentPicker ? (
        <React.Suspense fallback={null}>
          <LazyWorktreeParentPickerPopover
            open={model.parentPickerOpen}
            clickedChild={model.parentPicker.child}
            anchorElement={model.parentPicker.anchorElement}
            onOpenChange={model.handleParentPickerOpenChange}
          />
        </React.Suspense>
      ) : null}
    </>
  )
}
