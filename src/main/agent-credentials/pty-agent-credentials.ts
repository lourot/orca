import type { AgentStartupShell } from '../../shared/agent-launch/startup/tui-agent-startup-shell'
import { SHARED_SERVICE_AGENTS } from '../../shared/agent-credentials-types'
import {
  agentCredentialLaunchEnv,
  applyAgentCredentialLaunchEnv
} from './agent-credential-launch-env'
import { isPrivateOpenCodeLaunch } from './opencode-private-launch'

/**
 * Set the launch's repository credentials and delete every other managed name. Mutates
 * `envToDelete`: providers merge their own ambient env afterwards, so unset names must be listed.
 */
export function applyAgentCredentialsToPtyLaunch(input: {
  env: Record<string, string> | undefined
  envToDelete: string[]
  worktreeId: string | undefined
  local: boolean
  launchAgent: string | undefined
  /** The final command: only it shows whether OpenCode runs its own server. */
  launchCommand: string | undefined
  shell: AgentStartupShell
}): Record<string, string> | undefined {
  const credentials = agentCredentialLaunchEnv({
    workspaceId: input.worktreeId,
    local: input.local,
    privateLaunchAgent:
      input.launchAgent &&
      SHARED_SERVICE_AGENTS.has(input.launchAgent) &&
      isPrivateOpenCodeLaunch(input.launchCommand, input.shell)
        ? input.launchAgent
        : null
  })
  if (credentials.managedKeys.length === 0) {
    return input.env
  }
  const env = { ...input.env }
  for (const key of applyAgentCredentialLaunchEnv(env, credentials)) {
    if (!input.envToDelete.includes(key)) {
      input.envToDelete.push(key)
    }
  }
  for (const key of Object.keys(credentials.set)) {
    const index = input.envToDelete.indexOf(key)
    if (index !== -1) {
      input.envToDelete.splice(index, 1)
    }
  }
  return env
}

/** Spawn-site form of `applyAgentCredentialsToPtyLaunch`: always returns the env to launch with. */
export function applyPtyAgentCredentials(
  env: Record<string, string>,
  envToDelete: string[],
  local: boolean,
  launch: {
    worktreeId: string | undefined
    launchAgent: string | undefined
    launchCommand: string | undefined
    shell: AgentStartupShell
  }
): Record<string, string> {
  return applyAgentCredentialsToPtyLaunch({ env, envToDelete, local, ...launch }) ?? env
}
