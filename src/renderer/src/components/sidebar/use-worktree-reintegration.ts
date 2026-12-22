import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { resolveOwner } from '@/lib/workspace/ownership/resolve-owner'
import { useAppStore } from '@/store'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { composeWorktreeId, splitWorktreeId } from '../../../../shared/worktree/id'
import type { WorktreeReintegrationSnapshot } from '../../../../shared/worktree/reintegrate'
import { refreshGitStatusForWorktree } from '../right-sidebar/source-control/sync/git-status-refresh'

export const WORKTREE_REINTEGRATED_EVENT = 'orca:worktree-reintegrated'

/** Probe only the worktree whose menu is open. Git validates the same inputs again at confirm. */
export function useWorktreeReintegration(worktreeId: string, enabled: boolean) {
  const [available, setAvailable] = useState<WorktreeReintegrationSnapshot | null>(null)
  const [confirmation, setConfirmation] = useState<WorktreeReintegrationSnapshot | null>(null)
  const running = useRef(false)

  useEffect(() => {
    setAvailable(null)
    if (!enabled) {
      return
    }
    const owner = resolveOwner(useAppStore.getState(), { workspaceId: worktreeId })
    if (
      owner.kind !== 'resolved' ||
      owner.owner.endpoint.kind !== 'self' ||
      owner.owner.at !== LOCAL_EXECUTION_HOST_ID
    ) {
      return
    }
    let cancelled = false
    // Why guarded: test and older preload windows can lack the fork-only git bridge.
    void window.api?.git?.prepareWorktreeReintegration?.(worktreeId).then(
      (result) => {
        if (!cancelled) {
          setAvailable(result)
        }
      },
      () => {}
    )
    return () => {
      cancelled = true
    }
  }, [enabled, worktreeId])

  async function confirm(): Promise<void> {
    if (!confirmation || running.current) {
      return
    }
    running.current = true
    setConfirmation(null)
    const snapshot = confirmation
    const notification = toast.loading(
      translate('worktreeReintegration.running', 'Updating worktrees…')
    )
    try {
      const result = await window.api.git.reintegrateWorktree(snapshot)
      switch (result.status) {
        case 'updated':
          toast.success(
            translate('worktreeReintegration.updated', 'Both worktrees are up to date'),
            { id: notification }
          )
          break
        case 'up_to_date':
          toast.info(translate('worktreeReintegration.current', 'Already up to date'), {
            id: notification
          })
          break
        case 'blocked':
          toast.error(
            translate('worktreeReintegration.blocked', 'Could not update the worktrees'),
            { id: notification, description: result.detail }
          )
          break
        case 'rebase_restored':
          toast.error(
            translate('worktreeReintegration.restored', 'Rebase failed. The child was restored.'),
            { id: notification, description: result.detail }
          )
          break
        case 'rebase_recovery_needed':
          toast.error(
            translate(
              'worktreeReintegration.recovery',
              'Could not verify that the child was restored'
            ),
            {
              id: notification,
              duration: Infinity,
              description: result.detail,
              action: {
                label: translate('worktreeReintegration.openSourceControl', 'Open Source Control'),
                onClick: () => {
                  const state = useAppStore.getState()
                  if (state.setActiveWorktree(snapshot.childWorktreeId, LOCAL_EXECUTION_HOST_ID)) {
                    state.setRightSidebarTab('source-control')
                    state.setRightSidebarOpen(true)
                  }
                }
              }
            }
          )
          break
        case 'parent_failed':
          toast.error(
            translate('worktreeReintegration.parentFailed', 'Could not fast-forward the parent'),
            { id: notification, description: result.detail }
          )
          break
      }
    } catch (error) {
      toast.error(
        translate('worktreeReintegration.failed', 'Could not verify the worktree update'),
        {
          id: notification,
          description: error instanceof Error ? error.message : String(error)
        }
      )
    } finally {
      running.current = false
      window.dispatchEvent(new Event(WORKTREE_REINTEGRATED_EVENT))
      const state = useAppStore.getState()
      const repo = splitWorktreeId(snapshot.childWorktreeId)
      const worktrees = selectWorktreesByRepo(state)[repo?.repoId ?? ''] ?? []
      for (const checkout of [snapshot.child, snapshot.parent]) {
        const worktree = worktrees.find((entry) => entry.path === checkout.path)
        const fallback =
          checkout === snapshot.child
            ? snapshot.childWorktreeId
            : repo && composeWorktreeId(repo.repoId, checkout.path)
        const id = worktree?.id ?? fallback
        if (id) {
          void refreshGitStatusForWorktree({
            target: { kind: 'local' },
            ownerHostId: LOCAL_EXECUTION_HOST_ID,
            worktreeId: id,
            worktreePath: checkout.path,
            pushTarget: worktree?.pushTarget,
            deps: state
          }).catch(() => {})
        }
      }
    }
  }

  return {
    available: enabled && available?.childWorktreeId === worktreeId ? available : null,
    confirmation,
    setConfirmation,
    confirm
  }
}
