import { isAgentStatusFresh } from '../../../../../shared/agent-status/contracts/agent-status-freshness'
import type { RunningAgentTargetState } from './running-agent-targets'

/**
 * Whether an eligible status-backed row still claims its launch tab, so a live launch-agent title in
 * another split pane of that tab is not listed beside it. A stale row stays selectable, but it no
 * longer hides the pane whose current title proves an agent is there.
 */
export function eligibleStatusRowClaimsLaunchTab(
  state: Pick<RunningAgentTargetState, 'agentStatusByPaneKey'>,
  paneKey: string,
  now: number
): boolean {
  const entry = state.agentStatusByPaneKey.get(paneKey)
  return !entry || isAgentStatusFresh(entry, now)
}
