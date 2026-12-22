import { useCallback } from 'react'
import { authorityKey } from '../../../../../../shared/execution-host/host-authority'
import { parseExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { parseWorkspaceKey } from '../../../../../../shared/workspace/identity/workspace-scope'
import { resolveRecordOwner } from '@/lib/workspace/ownership/workspace-copy-owner'
import { selectDiffCommentView } from '@/store/slices/diff-comments/diff-comment-owner'
import type { useAppStore } from '@/store/index'
import type { Worktree } from '../../../../../../shared/worktree/types'

/** Context-menu commands the fork adds: color tags for the selection and the general-notes dialog. */
export function useWorktreeForkMenuCommands(args: {
  activeContextWorktrees: readonly Worktree[]
  getState: () => ReturnType<typeof useAppStore.getState>
  openModal: ReturnType<typeof useAppStore.getState>['openModal']
  setMenuOpenState: (open: boolean) => void
  updateWorktreeMeta: ReturnType<typeof useAppStore.getState>['updateWorktreeMeta']
  worktree: Worktree
}) {
  const handleAssignColorTag = useCallback(
    (colorTag: string | null) => {
      args.setMenuOpenState(false)
      void Promise.all(
        args.activeContextWorktrees.map((worktree) =>
          args.updateWorktreeMeta(
            worktree.id,
            { colorTag },
            { executionHostId: worktree.hostId ?? 'local' }
          )
        )
      )
    },
    [args]
  )
  const handleAddGeneralNote = useCallback(() => {
    const row = args.worktree
    if (parseWorkspaceKey(row.id)?.type === 'folder') {
      const host = parseExecutionHostId(row.hostId)
      const runtimeEnvironmentId =
        row.runtimeOwnerEnvironmentId ?? (host?.kind === 'runtime' ? host.environmentId : null)
      const owner = selectDiffCommentView(args.getState(), row.id, { runtimeEnvironmentId }).owner
      if (owner?.kind !== 'folder') {
        return
      }
      args.openModal('general-notes', {
        worktreeId: row.id,
        noteFolderHost: owner.executionHostId,
        noteFolderRuntime: owner.runtimeEnvironmentId
      })
      return
    }
    const copy = resolveRecordOwner(args.getState(), row)
    if (copy.kind !== 'resolved') {
      return
    }
    args.openModal('general-notes', {
      worktreeId: row.id,
      noteOwnerAuthority: authorityKey(copy.owner)
    })
  }, [args])
  return { handleAssignColorTag, handleAddGeneralNote }
}
