import {
  assertRuntimeEnvironmentCapability,
  callRuntimeRpc
} from '../../runtime/runtime-rpc-client'
import { translate } from '@/i18n/i18n'
import { WORKTREE_GENERAL_NOTES_RUNTIME_CAPABILITY } from '../../../../shared/worktree-runtime-capabilities'
import type { ReviewNoteField } from '../worktree-diff-comments-selector'
import type { FolderWorkspace } from '../../../../shared/folder-workspaces/folder-workspace-types'
import type { DiffCommentOwner } from '../diff-comment-owner'
import { toRuntimeWorktreeSelector } from '../../runtime/runtime-worktree-selector'
import { callHostRoute } from '@/runtime/host-route-call'
import { hostRouteForAuthority } from '@/runtime/runtime-client-target'
import { parseWorkspaceKey } from '../../../../shared/workspace-scope'

/** Refuses general notes for a server that would strip them and still answer success. */
async function assertHostKeepsField(field: ReviewNoteField, environmentId: string): Promise<void> {
  if (field === 'generalNotes') {
    await assertRuntimeEnvironmentCapability(
      environmentId,
      WORKTREE_GENERAL_NOTES_RUNTIME_CAPABILITY,
      translate(
        'generalNotes.hostUpdateRequired',
        'Update Orca on this host to save general notes.'
      )
    )
  }
}

/** Writes a workspace's whole review-note list to the host that owns it. */
export async function writeDiffCommentsToHost(
  owner: DiffCommentOwner,
  field: ReviewNoteField,
  notes: readonly unknown[]
): Promise<void> {
  const worktreeId = owner.worktreeId
  const scope = parseWorkspaceKey(worktreeId)
  if (scope?.type === 'folder' && owner.kind === 'folder') {
    const runtimeEnvironmentId = owner.runtimeEnvironmentId
    if (runtimeEnvironmentId) {
      await assertHostKeepsField(field, runtimeEnvironmentId)
    }
    const updated = runtimeEnvironmentId
      ? (
          await callHostRoute<{ folderWorkspace: FolderWorkspace | null }>(
            // Why local: the folder's catalog row lives on the server even when it names an SSH target.
            hostRouteForAuthority({
              endpoint: { kind: 'environment', environmentId: runtimeEnvironmentId },
              at: 'local'
            }),
            'folderWorkspace.update',
            { folderWorkspaceId: scope.folderWorkspaceId, updates: { [field]: notes } },
            { timeoutMs: 15_000 }
          )
        ).folderWorkspace
      : await window.api.folderWorkspaces.update({
          folderWorkspaceId: scope.folderWorkspaceId,
          updates: { [field]: notes }
        })
    if (!updated?.[field]) {
      throw new Error('Failed to persist folder workspace review notes')
    }
    return
  }
  if (owner.kind !== 'worktree') {
    throw new Error('The workspace host is unresolved; review notes were not saved.')
  }
  // The captured authority is the route: this app names the place it keeps the copy, a server owns its own.
  const { endpoint, at } = owner.authority
  if (endpoint.kind === 'self') {
    const meta = await window.api.worktrees.updateMeta({
      worktreeId,
      executionHostId: at,
      updates: { [field]: notes }
    })
    // Why: main answers null when it refuses or drops the write; reporting success would lose the notes.
    if (!meta) {
      throw new Error('This computer did not save the review notes.')
    }
    return
  }
  await assertHostKeepsField(field, endpoint.environmentId)
  await callRuntimeRpc(
    { kind: 'environment', environmentId: endpoint.environmentId },
    'worktree.set',
    { worktree: toRuntimeWorktreeSelector(worktreeId), [field]: notes },
    { timeoutMs: 15_000 }
  )
}
