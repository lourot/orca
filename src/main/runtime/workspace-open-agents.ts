import { recognizeAgentProcess } from '../../shared/agent-status/process/agent-process-recognition'
import { parsePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import { worktreeIdsEqual } from '../../shared/worktree/id'
import type { WorkspaceSessionState } from '../../shared/workspace-session/workspace-session-state-types'

/** `unknown` never blocks a caller: loss of evidence is not proof an agent is there. */
export type PaneAgentOpen = 'live' | 'sleeping' | 'none' | 'unknown'
export type WorkspaceAgentOpen = 'open' | 'none' | 'unknown'

export type OpenAgentProbeDeps = {
  /** Only the automation's own host: a same-id twin's PTYs belong to another host. */
  livePtyIdsForWorktree(worktreeId: string, connectionId: string | null): Iterable<string>
  /** Follows a pane to a re-minted PTY (cold restore, wake). */
  livePtyIdForPaneKey(paneKey: string): string | null
  /** Sticky launch, foreground or command evidence; never proof of life alone. */
  agentIdentityOfPty(ptyId: string): string | null
  paneKeysForPty(ptyId: string): Iterable<string>
  statusRowsForPane(paneKey: string): readonly { providerSessionOnly?: boolean }[]
  hookAgentPresence(ptyId: string): Promise<'live' | 'unverifiable' | 'exited' | null>
  /** Undefined when the controller cannot read it. */
  foregroundProcess(ptyId: string): Promise<string | null | undefined>
  /** True only with proof that the spawned shell holds the foreground. */
  shellForeground(ptyId: string): Promise<boolean>
  sessionForWorktree(worktreeId: string): WorkspaceSessionState | null | undefined
}

/**
 * Whether a coding agent's process is running in this PTY, in any turn state.
 * A plain shell, or a shell left at the prompt after the agent exited, is `none`.
 */
export async function readPtyAgentOpen(
  deps: OpenAgentProbeDeps,
  ptyId: string
): Promise<'live' | 'none' | 'unknown'> {
  const hasStatusRow = [...deps.paneKeysForPty(ptyId)].some((paneKey) =>
    deps.statusRowsForPane(paneKey).some((row) => row.providerSessionOnly !== true)
  )
  if (!deps.agentIdentityOfPty(ptyId) && !hasStatusRow) {
    // An agent started by hand is only recognised once it is the foreground process.
    const process = await readOrUndefined(() => deps.foregroundProcess(ptyId))
    return process && recognizeAgentProcess(process) ? 'live' : 'none'
  }
  const presence = await readOrUndefined(() => deps.hookAgentPresence(ptyId))
  if (presence === 'live') {
    return 'live'
  }
  if (presence === 'exited') {
    return 'none'
  }
  const process = await readOrUndefined(() => deps.foregroundProcess(ptyId))
  if (process && recognizeAgentProcess(process)) {
    return 'live'
  }
  return (await readOrUndefined(() => deps.shellForeground(ptyId))) ? 'none' : 'unknown'
}

/** A live agent in the pane's PTY, or a sleeping agent conversation whose tab is still open. */
export async function readPaneAgentOpen(
  deps: OpenAgentProbeDeps,
  paneKey: string,
  worktreeId: string
): Promise<PaneAgentOpen> {
  const ptyId = deps.livePtyIdForPaneKey(paneKey)
  if (ptyId) {
    return await readPtyAgentOpen(deps, ptyId)
  }
  return sleepingAgentPaneKeys(deps, worktreeId, undefined).has(paneKey) ? 'sleeping' : 'none'
}

/** Any live or sleeping agent in the workspace; terminals without an agent and editor tabs never count. */
export async function readWorkspaceAgentOpen(
  deps: OpenAgentProbeDeps,
  worktreeId: string,
  connectionId: string | null
): Promise<WorkspaceAgentOpen> {
  if (sleepingAgentPaneKeys(deps, worktreeId, connectionId).size > 0) {
    return 'open'
  }
  let unknown = false
  for (const ptyId of deps.livePtyIdsForWorktree(worktreeId, connectionId)) {
    const verdict = await readPtyAgentOpen(deps, ptyId)
    if (verdict === 'live') {
      return 'open'
    }
    unknown ||= verdict === 'unknown'
  }
  return unknown ? 'unknown' : 'none'
}

/**
 * Slept agents whose tab is still in the workspace. Quit and live records are restore
 * checkpoints, not sleep: one left behind by a finished agent would block runs forever.
 * `connectionId` undefined matches every host.
 */
function sleepingAgentPaneKeys(
  deps: OpenAgentProbeDeps,
  worktreeId: string,
  connectionId: string | null | undefined
): Set<string> {
  const session = deps.sessionForWorktree(worktreeId)
  const paneKeys = new Set<string>()
  if (!session) {
    return paneKeys
  }
  const openTabIds = new Set(
    Object.values(session.tabsByWorktree ?? {})
      .flat()
      .filter((tab) => worktreeIdsEqual(tab.worktreeId, worktreeId))
      .map((tab) => tab.id)
  )
  for (const [paneKey, record] of Object.entries(session.sleepingAgentSessionsByPaneKey ?? {})) {
    const tabId = record.tabId ?? parsePaneKey(paneKey)?.tabId
    if (
      (record.origin === undefined || record.origin === 'worktree-sleep') &&
      (connectionId === undefined || (record.connectionId ?? null) === connectionId) &&
      worktreeIdsEqual(record.worktreeId, worktreeId) &&
      tabId !== undefined &&
      openTabIds.has(tabId) &&
      deps.livePtyIdForPaneKey(paneKey) === null
    ) {
      paneKeys.add(paneKey)
    }
  }
  return paneKeys
}

async function readOrUndefined<T>(read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read()
  } catch {
    return undefined
  }
}
