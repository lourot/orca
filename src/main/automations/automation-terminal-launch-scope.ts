import {
  getRepoExecutionHostId,
  isLocalExecutionHost
} from '../../shared/execution-host/execution-host'
import { agentCredentialLaunchEnv } from '../agent-credentials/agent-credential-launch-env'
import {
  launchAutomationTerminalAgent as launchUnscoped,
  type AutomationTerminalAgentLaunch
} from './launch/automation-terminal-launch'

export { runOwnHandle } from './launch/automation-terminal-launch'

/**
 * Reuse only a session started with the current agent-credential scope: a live terminal keeps the
 * env it started with, so a run under a changed binding must open a fresh one. Old sessions keep
 * running with their own scope.
 */
export async function launchAutomationTerminalAgent(
  ...[runtime, request]: Parameters<typeof launchUnscoped>
): Promise<AutomationTerminalAgentLaunch> {
  const { automation, target } = request
  if (automation.workspaceMode !== 'existing' || !automation.workspaceId) {
    return launchUnscoped(runtime, request)
  }
  const credentialStamp = agentCredentialLaunchEnv({
    workspaceId: automation.workspaceId,
    local: isLocalExecutionHost(getRepoExecutionHostId(target.repo)),
    privateLaunchAgent: null
  }).stamp
  const launched = await launchUnscoped(runtime, {
    ...request,
    runs: request.runs.filter((run) => run.credentialStamp === credentialStamp)
  })
  return { ...launched, credentialStamp }
}
