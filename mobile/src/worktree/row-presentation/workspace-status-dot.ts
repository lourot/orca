import { resolveWorkspaceStatusDotVisualSource } from '../../../../src/shared/workspace-status-dot-palette'
import {
  getWorkspaceStatus,
  withDefaultWorkspaceStatuses
} from '../../../../src/shared/workspace/status/workspace-statuses'
import type { WorkspaceStatusDefinition } from '../../../../src/shared/worktree/types'
import type { Worktree } from '../workspace-list/workspace-list-types'

/** Older hosts only report terminal activity. Unread messages alone do not prove an open tab. */
export function workspaceStatusDot(
  row: Pick<
    Worktree,
    'workspaceStatus' | 'hasHostSidebarActivity' | 'hasAttachedPty' | 'liveTerminalCount'
  >,
  catalog: readonly WorkspaceStatusDefinition[]
) {
  const statuses = withDefaultWorkspaceStatuses(catalog)
  const id = getWorkspaceStatus(row, statuses)
  const definition = statuses.find((status) => status.id === id)
  const filled = row.hasHostSidebarActivity ?? (row.hasAttachedPty || row.liveTerminalCount > 0)
  const source = resolveWorkspaceStatusDotVisualSource(id, definition, filled)
  return {
    label: definition?.label ?? id,
    color: typeof source === 'string' ? undefined : source.color,
    filled
  }
}
