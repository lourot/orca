import { WORKSPACE_COLOR_TAG_CAPABILITY } from '../../../src/shared/worktree-runtime-capabilities'
import { WorkspaceColorSheet } from './workspace-color-sheet'
import { useState } from 'react'
import { openExternalLink } from '../platform/external-link'
import { Pressable, Text, View } from 'react-native'
import { Palette, Edit3, Moon, Pin, PinOff } from 'lucide-react-native'
import { buildWorktreeNavigationActions } from '../agent-history/worktree-navigation-actions'
import { workspaceRouteHref } from '../navigation/workspace-execution-host'
import { useWorkspaceServer } from '../worktree/execution-hosts/workspace-server'
import { ActionSheetContent } from '../components/sheets/ActionSheetModal'
import { BottomDrawer } from '../components/bottom-drawer/BottomDrawer'
import { BottomDrawerModalHost } from '../components/bottom-drawer/bottom-drawer-modal-host'
import { ConfirmModal } from '../components/sheets/ConfirmModal'
import { OrcaHookTrustDrawer } from '../components/hook-trust/OrcaHookTrustDrawer'
import { NewWorktreeModalController } from '../new-workspace/creation/modal/NewWorktreeModalController'
import { hostNewWorktreeSessionRoute } from '../host-new-worktree-session-route'
import type { Worktree } from '../worktree/workspace-list/workspace-list-types'
import { WorkspaceOptionsSheet } from './workspace-options/workspace-options-sheet'
import { HostNewBotSheet } from './host-new-bot-sheet'
import { WorkspaceDetailsSheet } from './workspace-actions/workspace-details-sheet'
import { WorkspaceRenameSheet } from './workspace-actions/workspace-rename-sheet'
import { WorkspaceStatusSheet } from './workspace-actions/workspace-status-sheet'
import { WorkspaceDeleteConfirmSheet } from './workspace-actions/workspace-delete-confirm-sheet'
import { useWorkspaceRowMenuActions } from './workspace-actions/use-workspace-row-menu-actions'
import { useWorkspaceHandToBot } from './workspace-actions/use-workspace-hand-to-bot'
import { useBottomDrawerFollowUp } from '../components/bottom-drawer/use-bottom-drawer-follow-up'
import type { HostScreenController } from './use-host-screen-controller'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import type { ActionSheetAction } from '../components/sheets/ActionSheetModal'
import { MobileRepoIcon } from '../components/icons/MobileRepoIcon'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { useRepoLookById } from './catalog/host-repo-looks'
import { HostUpdateToast } from '../host-update-notice/HostUpdateNotice'
import { isRemoteExecutionHostId } from '../../../src/shared/execution-host/execution-host'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

// The sheet's one muted line: the project, then the branch when the name doesn't already say it.
function workspaceSubjectLine(row: Worktree): string {
  const branch = row.branch.replace(/^refs\/heads\//, '')
  const name = row.displayName || row.repo
  return [row.repo, branch && branch !== name ? branch : null].filter(Boolean).join(' · ')
}

export function HostScreenOverlays({ controller }: { controller: HostScreenController }) {
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const insets = useSafeAreaInsets()
  // A workspace on a server the computer reaches: its refusal names that server.
  const deleteHostId = controller.actions.deleteFailure?.item.hostId
  const deleteServerName =
    deleteHostId && isRemoteExecutionHostId(deleteHostId)
      ? controller.state.hostLabelById.get(deleteHostId)
      : undefined
  const {
    actions,
    catalog,
    client,
    connState,
    existingWorktreePaths,
    hostCapabilities,
    hostDisplay,
    hostId,
    state
  } = controller
  const actionTarget = state.actionTarget
  const repoLookById = useRepoLookById(controller.sectionsResult.repoById)
  // Tied to the menu's row, so a menu closed elsewhere never reopens on the rename sheet.
  const [renameTarget, setRenameTarget] = useState<Worktree | null>(null)
  const [colorTarget, setColorTarget] = useState<Worktree | null>(null)
  const closeActionSheet = () => {
    setColorTarget(null)
    setRenameTarget(null)
    setStatusTarget(null)
    setHandOffChoices(null)
    handToBot.reset()
    state.setConfirmDelete(null)
    state.setActionTarget(null)
  }
  const menuFollowUp = useBottomDrawerFollowUp(closeActionSheet)
  // A server row's screens are offered by what that server supports, not the desktop.
  const actionServer = useWorkspaceServer({
    client,
    connState,
    desktopCapabilities: hostCapabilities,
    executionHost: actionTarget?.hostId
  })
  const rowMenuActions = useWorkspaceRowMenuActions({
    controller,
    row: actionTarget,
    server: actionServer,
    onRename: setRenameTarget,
    onMoveToStatus: setStatusTarget,
    onHandToBot: handToBot.open,
    onChooseHandOff: setHandOffChoices
  })
  const repoLook = actionTarget ? repoLookById.get(actionTarget.repoId) : undefined

  const canColor =
    connState === 'connected' &&
    hostCapabilities.includes(WORKSPACE_COLOR_TAG_CAPABILITY) &&
    (!actionServer.server ||
      (actionServer.server.state === 'connected' &&
        actionServer.server.gates.hostCapabilities.includes(WORKSPACE_COLOR_TAG_CAPABILITY)))
  return (
    <>
      <WorkspaceOptionsSheet controller={controller} />
      <HostNewBotSheet controller={controller} />
      {handToBot.newBotSheet}

      {/* iOS cannot present over a closing sibling Modal; delete's confirm, trust prompt and failure share one. */}
      <BottomDrawerModalHost>
        <BottomDrawer
          visible={actionTarget != null}
          dismissible={!handToBot.busy}
          {...menuFollowUp.drawerProps}
        >
          {state.confirmDelete ? (
            <View>
              <View style={styles.confirmContent}>
                <Text style={styles.confirmTitle}>
                  {t('hostScreen.hostScreenOverlays.deleteWorktree', 'Delete Worktree')}
                </Text>
                <Text style={styles.confirmMessage}>
                  {t(
                    'hostScreen.hostScreenOverlays.deleteConfirmMessage',
                    'Delete "{{name}}" ({{branch}})?',
                    {
                      name: state.confirmDelete.displayName || state.confirmDelete.repo,
                      branch: state.confirmDelete.branch
                    }
                  )}
                </Text>
                {state.confirmDelete.recipeEnvironment ? (
                  <Text style={styles.confirmMessage}>
                    {state.confirmDelete.recipeEnvironment.destroys === false
                      ? t(
                          'hostScreen.hostScreenOverlays.deleteKeepsEnvironment',
                          'The environment "{{environment}}" that Orca created for it keeps running: its recipe has no destroy step.',
                          { environment: state.confirmDelete.recipeEnvironment.name }
                        )
                      : t(
                          'hostScreen.hostScreenOverlays.deleteDestroysEnvironment',
                          'This also destroys the environment "{{environment}}" that Orca created for it, with any uncommitted work and running terminals on it.',
                          { environment: state.confirmDelete.recipeEnvironment.name }
                        )}
                  </Text>
                ) : null}
              </View>
              <View style={styles.confirmButtons}>
                <Pressable
                  style={({ pressed }) => [
                    styles.confirmBtn,
                    styles.confirmBtnCancel,
                    pressed && styles.confirmBtnPressed
                  ]}
                  onPress={() => state.setConfirmDelete(null)}
                >
                  <Text style={styles.confirmBtnCancelText}>{t('common.cancel', 'Cancel')}</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.confirmBtn,
                    styles.confirmBtnDestructive,
                    pressed && styles.confirmBtnPressed
                  ]}
                  onPress={() => {
                    if (state.confirmDelete) {
                      void actions.handleDeleteWorktree(state.confirmDelete)
                    }
                    state.setConfirmDelete(null)
                    state.setActionTarget(null)
                  }}
                >
                  <Text style={styles.confirmBtnDestructiveText}>
                    {t('common.delete', 'Delete')}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : actionTarget &&
            (actionTarget.workspaceKind === 'folder-workspace' || colorTarget === actionTarget) ? (
            canColor ? (
              <WorkspaceColorSheet
                controller={controller}
                row={actionTarget}
                enabled={canColor}
                onClose={closeActionSheet}
              />
            ) : (
              <Text style={styles.confirmTitle}>
                {t('hostScreen.visual.unavailable', 'Color editing unavailable on this host')}
              </Text>
            )
          ) : actionTarget && renameTarget === actionTarget ? (
            <WorkspaceRenameSheet
              hostId={hostId ?? ''}
              hostName={hostDisplay.title}
              row={actionTarget}
              rename={actions.renameWorktree}
              blockedOffline={actions.workspaceRenameWrite.blockedOffline}
              onClose={closeActionSheet}
            />
          ) : actionTarget && statusTarget === actionTarget ? (
            <WorkspaceStatusSheet
              row={actionTarget}
              statuses={state.view.workspaceStatuses}
              onPick={actions.setWorktreeStatus}
              onClose={closeActionSheet}
            />
          ) : actionTarget && handToBot.target === actionTarget ? (
            handToBot.sheet(actionTarget, closeActionSheet)
          ) : handOffChoices ? (
            <ActionSheetContent
              title={t('hostScreen.hostScreenOverlays.handOff', 'Hand off')}
              actions={handOffChoices.map((choice) => ({
                ...choice,
                onPress: () => {
                  setHandOffChoices(null)
                  choice.onPress()
                }
              }))}
            />
          ) : (
            <ActionSheetContent
              actions={
                actionTarget
                  ? [
                      ...buildWorktreeNavigationActions({
                        hostId,
                        worktreeId: actionTarget.worktreeId,
                        worktreeName: actionTarget.displayName || actionTarget.repo,
                        executionHost: actionServer.routeHost,
                        hostCapabilities:
                          actionServer.server?.gates.hostCapabilities ?? hostCapabilities,
                        navigate: actions.navigateFromHostList,
                        onDone: () => state.setActionTarget(null)
                      }),
                      ...(canColor
                        ? [
                            {
                              id: 'color',
                              label: t('hostScreen.visual.color', 'Workspace color'),
                              icon: Palette,
                              onPress: () => setColorTarget(actionTarget)
                            }
                          ]
                        : []),
                      {
                        id: 'rename',
                        label: t('hostScreen.hostScreenOverlays.rename', 'Rename'),
                        icon: Edit3,
                        onPress: () => setRenameTarget(actionTarget)
                      },
                      // Server sleep is not offered yet; the desktop would sleep its own id.
                      ...(actionServer.server
                        ? []
                        : [
                            {
                              id: 'sleep',
                              label: t('hostScreen.hostScreenOverlays.sleep', 'Sleep'),
                              icon: Moon,
                              onPress: () => {
                                actions.putWorktreeToSleep(actionTarget)
                                state.setActionTarget(null)
                              }
                            }
                          ]),
                      {
                        id: 'togglePin',
                        label: isWorktreePinned(actionTarget, state.pinnedIds)
                          ? t('hostScreen.hostScreenOverlays.unpin', 'Unpin')
                          : t('hostScreen.hostScreenOverlays.pin', 'Pin'),
                        icon: isWorktreePinned(actionTarget, state.pinnedIds) ? PinOff : Pin,
                        onPress: () => {
                          actions.togglePin(actionTarget)
                          state.setActionTarget(null)
                        }
                      },
                      {
                        id: 'delete',
                        label: t('common.delete', 'Delete'),
                        destructive: true,
                        onPress: () => state.setConfirmDelete(actionTarget),
                        // Like desktop, git can't remove a primary checkout; older hosts omit the flag.
                        ...(actionTarget.isMainWorktree === true
                          ? {
                              disabled: true,
                              hint: t(
                                'hostScreen.hostScreenOverlays.primaryWorktreeDeleteHint',
                                "Primary worktree — can't be deleted. Remove the project instead."
                              )
                            }
                          : {})
                      }
                    ]
                  : []
              }
            >
              {actionTarget ? (
                <WorkspaceDetailsSheet
                  row={actionTarget}
                  onOpenLink={(url) => {
                    openExternalLink(url)
                    state.setActionTarget(null)
                  }}
                />
              ) : null}
            </ActionSheetContent>
          )}
        </BottomDrawer>

        <OrcaHookTrustDrawer
          visible={actions.archiveTrustRequest != null}
          prompt={actions.archiveTrustRequest?.prompt ?? null}
          onRunOnce={() => void actions.approveArchiveTrust(false)}
          onAlwaysTrust={() => void actions.approveArchiveTrust(true)}
          onDontRun={actions.skipArchiveHook}
          onClose={actions.cancelArchiveTrust}
        />

        <ConfirmModal
          visible={actions.archiveHookFailure != null}
          title={t('hostScreen.hostScreenOverlays.deleteFailed', 'Failed to delete "{{name}}"', {
            name:
              actions.archiveHookFailure?.item.displayName || actions.archiveHookFailure?.item.repo
          })}
          message={actions.archiveHookFailure?.message}
          confirmLabel={t('common.delete', 'Delete')}
          destructive
          onConfirm={actions.deleteDespiteArchiveHookFailure}
          onCancel={actions.dismissArchiveHookFailure}
        />

        <ConfirmModal
          visible={actions.deleteFailure != null && !actions.deleteFailure.hostUpdate}
          title={t('hostScreen.hostScreenOverlays.deleteFailed', 'Failed to delete "{{name}}"', {
            name: actions.deleteFailure?.item.displayName || actions.deleteFailure?.item.repo
          })}
          message={actions.deleteFailure?.message}
          confirmLabel={t('common.ok', 'OK')}
          cancelLabel={null}
          onConfirm={actions.dismissDeleteFailure}
          onCancel={actions.dismissDeleteFailure}
        />
      </BottomDrawerModalHost>

      <HostUpdateToast
        visible={actions.deleteFailure?.hostUpdate === true}
        {...(deleteServerName ? { serverName: deleteServerName } : {})}
        onDismiss={actions.dismissDeleteFailure}
        bottomInset={insets.bottom}
        {...(hostId ? { hostId } : {})}
      />

      <ConfirmModal
        visible={state.confirmRemoveHost}
        title={t('hostScreen.hostScreenOverlays.removeHost', 'Remove Host')}
        message={t(
          'hostScreen.hostScreenOverlays.removeHostMessage',
          'Remove "{{name}}"? You can re-pair later.',
          { name: state.hostName }
        )}
        confirmLabel={t('common.remove', 'Remove')}
        destructive
        onConfirm={() => void actions.handleRemoveHost()}
        onCancel={() => state.setConfirmRemoveHost(false)}
      />

      <NewWorktreeModalController
        visible={state.showNewWorktree}
        client={client}
        hostCapabilities={hostCapabilities}
        hostId={hostId}
        hostLabelById={state.hostLabelById}
        existingWorktreePaths={existingWorktreePaths}
        existingWorktrees={state.worktrees}
        // Use the platform opener: React Native Linking.openURL resolves without opening anything inside the shell’s WebView.
        openExternalUrl={openExternalLink}
        onCreated={(worktreeId, worktreeName, warning, executionHost) => {
          void catalog.fetchWorktrees({ allowDuringModal: true })
          actions.navigateFromHostList(
            workspaceRouteHref(
              hostNewWorktreeSessionRoute(hostId, worktreeId, worktreeName, warning),
              executionHost
            )
          )
        }}
        onClose={actions.closeNewWorktreeModal}
      />
    </>
  )
}
