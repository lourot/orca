import type { RenderRow } from './render-row'
import { getWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'
import { getFolderWorkspaceHostIdentity } from '../../../../../../shared/folder-workspaces/folder-workspace-worktree'

/** Row indexes of every visible occurrence of each workspace, keyed by host identity. */
export function buildOccurrencesByIdentity(rows: readonly RenderRow[]): Map<string, number[]> {
  const occurrencesByIdentity = new Map<string, number[]>()
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]
    if (row.type !== 'item' && row.type !== 'folder-workspace') {
      continue
    }
    const identity =
      row.type === 'item'
        ? getWorktreeHostIdentity(row.worktree)
        : getFolderWorkspaceHostIdentity(row.folderWorkspace)
    const occurrences = occurrencesByIdentity.get(identity)
    if (occurrences) {
      occurrences.push(index)
    } else {
      occurrencesByIdentity.set(identity, [index])
    }
  }
  return occurrencesByIdentity
}
