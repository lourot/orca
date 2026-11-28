import type { RuntimeWorktreeListResult } from '../shared/runtime-types'
import type { ExecutionHostId } from '../shared/execution-host'
import { isFloatingWorkspaceId } from '../shared/floating-workspace-worktree'
import type { RuntimeClient } from './runtime-client'
import { RuntimeClientError } from './runtime/types'
import { isLaunchedByAnotherRuntime } from './runtime/runtime-source-fence'
import {
  getCallerExecutionHostId,
  selectEnclosingWorktreeSelectionOnHost,
  selectWorktreeIdOnHost,
  type WorkspaceSelectionPurpose
} from './caller-host-worktree-selection'

/** The workspace this Orca terminal names; native folders and the floating terminal have no catalog row. */
export function selectCallerTerminalWorkspace(
  catalog: Parameters<typeof selectWorktreeIdOnHost>[0],
  hostId: ExecutionHostId
): string | undefined {
  const worktreeId = process.env.ORCA_WORKTREE_ID
  const trimmed = worktreeId?.trim()
  if (isFloatingWorkspaceId(worktreeId)) {
    return undefined
  }
  if (worktreeId && trimmed && !trimmed.startsWith('folder:')) {
    const scoped = selectWorktreeIdOnHost(catalog, worktreeId, hostId)
    if (!scoped) {
      throw new RuntimeClientError(
        'selector_not_found',
        `This terminal's workspace ${worktreeId} is not listed by Orca on this host. Run the command from a workspace directory or pass --worktree <selector> (or all) where the command accepts it.`
      )
    }
    return scoped
  }
  return [trimmed, process.env.ORCA_WORKSPACE_ID?.trim()].find((id) => id?.startsWith('folder:'))
}

/** The cwd's worktree, else the calling terminal's workspace; undefined keeps the runtime default. */
export async function resolveLocalCallerWorktreeSelector(
  cwd: string,
  client: RuntimeClient,
  purpose: WorkspaceSelectionPurpose = 'worktree'
): Promise<string | undefined> {
  const catalog = await client
    .call<RuntimeWorktreeListResult>('worktree.list', { limit: 10_000 })
    .then((response) => response.result.worktrees)
    .catch(() => undefined)
  // Without the catalog neither cwd nor the terminal id can be checked; keep the runtime default.
  if (!catalog) {
    return undefined
  }
  const hostId = getCallerExecutionHostId()
  const enclosing = selectEnclosingWorktreeSelectionOnHost(
    catalog,
    cwd,
    hostId,
    process.env.ORCA_WORKTREE_ID,
    purpose
  )
  if (enclosing || isLaunchedByAnotherRuntime(process.env, client.userDataPath)) {
    return enclosing?.selector
  }
  // An Orca terminal knows its workspace; without this an unmanaged cwd lands in the focused one.
  return selectCallerTerminalWorkspace(catalog, hostId)
}
