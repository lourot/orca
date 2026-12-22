import type { AgentStatusIpcPayload } from '../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import { isRemoteRuntimePtyId } from '../../../../shared/remote-runtime/remote-runtime-pty-id'
import type { RuntimeTerminalSummary } from '../../../../shared/terminal/runtime/runtime-terminal-contracts'
import type { RuntimeTerminalProviderSession } from '../../../../shared/agent-session/lifecycle/agent-session-resume'
import { parseAppSshPtyId } from '../../../../shared/remote-runtime/ssh/ssh-pty-id'
import type { ObservedAgentStatusPaneIdentity } from '../../../ipc/agent-hooks/agent-status-ipc-boundary'
import { isPaneLocalHookRow } from '../../session-lifecycle/projection/hook-row-pane-resume-record'

/**
 * The conversation a running local pane's agent owns, for messaging it natively; null when it may
 * be stale or belongs to another host. Hook freshness is not required: an idle agent is a target.
 */
export function selectPaneProviderSession(args: {
  summary: RuntimeTerminalSummary
  rows: readonly AgentStatusIpcPayload[]
  observed: ObservedAgentStatusPaneIdentity
  currentProcessIncarnation: () => string | null
}): RuntimeTerminalProviderSession | null {
  const { summary } = args
  if (
    !summary.connected ||
    summary.exitCause ||
    !summary.ptyId ||
    isRemoteRuntimePtyId(summary.ptyId) ||
    parseAppSshPtyId(summary.ptyId) !== null
  ) {
    return null
  }
  const row = args.rows.reduce<AgentStatusIpcPayload | null>(
    (latest, candidate) =>
      candidate.providerSession && (!latest || candidate.receivedAt > latest.receivedAt)
        ? candidate
        : latest,
    null
  )
  if (
    !row?.providerSession ||
    row.restoredUnconfirmed === true ||
    !isTuiAgent(row.agentType) ||
    row.agentType !== summary.agentIdentity ||
    !isPaneLocalHookRow(row, summary.worktreeId)
  ) {
    return null
  }
  // Unobserved rows (hydrated, evicted) have no ingestion identity to fence; the checks above still apply.
  if (
    args.observed.kind === 'observed' &&
    args.observed.processIncarnation !== args.currentProcessIncarnation()
  ) {
    return null
  }
  const { key, id, cwd, transcriptPath } = row.providerSession
  return {
    agent: row.agentType,
    key,
    id,
    ...(cwd ? { cwd } : {}),
    ...(transcriptPath ? { transcriptPath } : {})
  }
}
