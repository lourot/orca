import type { FolderWorkspace } from '../../../../../../shared/folder-workspaces/folder-workspace-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { parseExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { getWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'

/** Match folder copies on their owner, including legacy records without an explicit host. */
export function folderRecordKey(id: string, hostId: string | null | undefined): string {
  return `${parseExecutionHostId(hostId)?.id ?? ''}\0${id}`
}

/** Keep card metadata current without replacing main's ordering facts. */
export function windowRecordOf(
  records: ReadonlyMap<string, Worktree>,
  worktree: Worktree
): Worktree {
  return records.get(getWorktreeHostIdentity(worktree)) ?? worktree
}

/** Match the window's folder metadata without confusing same-id copies on other hosts. */
export function windowFolderRecordOf(
  records: ReadonlyMap<string, FolderWorkspace>,
  folder: FolderWorkspace
): FolderWorkspace {
  return records.get(folderRecordKey(folder.id, folder.executionHostId)) ?? folder
}
