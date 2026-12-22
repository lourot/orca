import { WORKTREE_TAGS_RUNTIME_CAPABILITY } from '../../../shared/remote-runtime/protocol/worktree-runtime-capabilities'
import { assertRuntimeEnvironmentCapability } from './rpc/compatibility/runtime-capability-proof'
import type { RuntimeClientTarget } from '../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { translate } from '@/i18n/i18n'
import { assertWorkspaceAttachmentWriteCapability } from './workspace-links/runtime-workspace-attachment-capabilities'

/** Refuses a tag write to a paired runtime that predates tags, which would drop it silently. */
export async function assertWorkspaceTagWriteCapability(
  target: RuntimeClientTarget
): Promise<void> {
  if (target.kind !== 'environment') {
    return
  }
  await assertRuntimeEnvironmentCapability(
    target.environmentId,
    WORKTREE_TAGS_RUNTIME_CAPABILITY,
    translate('workspace.tags.updateRuntime', 'Update the remote runtime to tag workspaces')
  )
}

type FolderWorkspaceWrite = Parameters<typeof assertWorkspaceAttachmentWriteCapability>[1] & {
  tags?: unknown
}

/** True when a folder update writes links or tags to a paired runtime that may predate them. */
export function needsFolderWorkspaceWriteCapabilityCheck(
  target: RuntimeClientTarget,
  updates: FolderWorkspaceWrite
): boolean {
  return (
    target.kind === 'environment' &&
    (updates.linkedItems !== undefined || updates.tags !== undefined)
  )
}

/**
 * Checks the links and tags a folder update writes. Returns the single check's own promise when
 * only one applies, so awaiting it takes no more ticks than awaiting that check directly.
 */
export function assertFolderWorkspaceWriteCapabilities(
  target: RuntimeClientTarget,
  updates: FolderWorkspaceWrite
): Promise<void> {
  if (updates.tags === undefined) {
    return assertWorkspaceAttachmentWriteCapability(target, updates)
  }
  if (updates.linkedItems === undefined) {
    return assertWorkspaceTagWriteCapability(target)
  }
  return Promise.all([
    assertWorkspaceAttachmentWriteCapability(target, updates),
    assertWorkspaceTagWriteCapability(target)
  ]).then(() => undefined)
}
