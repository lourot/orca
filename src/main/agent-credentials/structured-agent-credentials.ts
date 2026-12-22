import type { AgentSessionRecord } from '../../shared/agent-session/lifecycle/agent-session-record'
import { isNativeLocalLocation } from '../../shared/execution-host/execution-host'
import {
  agentCredentialLaunchEnv,
  applyAgentCredentialLaunchEnv
} from './agent-credential-launch-env'

/**
 * A structured chat's credentials from its session's workspace. Applied after sealing so session
 * identity cannot overwrite it. Chats never run a private OpenCode server, so shared-service
 * variables stay deleted.
 */
export function withAgentCredentials(
  record: Pick<AgentSessionRecord, 'location'>,
  env: Record<string, string>,
  envToDelete: readonly string[]
): { env: Record<string, string>; envToDelete: string[] } {
  const { location } = record
  const credentials = agentCredentialLaunchEnv({
    workspaceId: location.workspaceKind === 'git-worktree' ? location.workspaceId : undefined,
    local: isNativeLocalLocation(location),
    privateLaunchAgent: null
  })
  const next = { ...env }
  const unset = applyAgentCredentialLaunchEnv(next, credentials)
  return {
    env: next,
    envToDelete: [
      ...envToDelete.filter((key) => !Object.hasOwn(credentials.set, key) && !unset.includes(key)),
      ...unset
    ]
  }
}
