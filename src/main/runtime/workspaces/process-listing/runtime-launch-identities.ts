import type { AgentStatusIpcPayload } from '../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { PaneAgentIdentity } from '../../../agent-hooks/server/pane-agent-identity'

/**
 * Resume identities this main process seeded for agents that have reported nothing since, whose
 * pane still runs the launch each describes. Never a status: callers list them identity-only.
 */
export function selectLiveLaunchIdentities(
  rows: readonly AgentStatusIpcPayload[],
  deps: {
    /** When this process seeded the pane's unreported identity; undefined for any other row. */
    seededAt: (paneKey: string) => number | undefined
    identityOf: (row: AgentStatusIpcPayload) => PaneAgentIdentity | null
    isLaunchHeldSince: (paneKey: string, agent: string, notAfter: number) => boolean
  }
): AgentStatusIpcPayload[] {
  return rows.flatMap((row) => {
    if (
      row.providerSessionOnly !== true ||
      row.connectionId !== null ||
      row.structuredHost ||
      row.paneSleep ||
      row.restoredUnconfirmed === true ||
      !row.providerSession ||
      !row.agentType
    ) {
      return []
    }
    const seededAt = deps.seededAt(row.paneKey)
    if (seededAt === undefined || !deps.isLaunchHeldSince(row.paneKey, row.agentType, seededAt)) {
      return []
    }
    const identity = deps.identityOf(row)
    return identity && !identity.ended ? [identity.status] : []
  })
}
