import { parseWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import { FOLDER_WORKSPACE_INSTANCE_SEPARATOR, splitWorktreeId } from '../../shared/worktree/id'
import {
  hasSharedServiceAgentCredentialVariable,
  readManagedAgentCredentialNames,
  selectAgentCredentials
} from './agent-credential-store'

export type AgentCredentialLaunchEnv = {
  /** Values to set; never log or persist. */
  set: Record<string, string>
  /** Every managed name: delete all of them before applying `set`. */
  managedKeys: string[]
  /** Non-secret identity of the selected scope, or `closed`. */
  stamp: string
}

function repoIdOfWorkspace(workspaceId: string | undefined): string | null {
  if (!workspaceId || workspaceId.includes(FOLDER_WORKSPACE_INSTANCE_SEPARATOR)) {
    return null
  }
  const scope = parseWorkspaceKey(workspaceId)
  if (scope?.type === 'folder') {
    return null
  }
  const parsed = splitWorktreeId(scope?.type === 'worktree' ? scope.worktreeId : workspaceId)
  return parsed?.repoId && parsed.worktreePath ? parsed.repoId : null
}

/**
 * Per-launch agent credentials from the launch's registered repository. Anything not local, not a
 * repository worktree, or not bound gets every managed name deleted and none set.
 */
export function agentCredentialLaunchEnv(input: {
  workspaceId: string | undefined
  /** False for SSH, WSL and remote execution hosts. */
  local: boolean
  /** The agent Orca launches with its own private server (OpenCode `--standalone`), or null. */
  privateLaunchAgent: string | null
}): AgentCredentialLaunchEnv {
  const managedKeys = readManagedAgentCredentialNames()
  const closed = { set: {}, managedKeys, stamp: 'closed' }
  if (managedKeys.length === 0) {
    return closed
  }
  const repoId = input.local ? repoIdOfWorkspace(input.workspaceId) : null
  if (!repoId) {
    return closed
  }
  const selection = selectAgentCredentials(repoId)
  if (selection.kind !== 'profile') {
    return closed
  }
  const set: Record<string, string> = {}
  for (const entry of selection.variables) {
    // A shared-service agent would hand this scope to every later client of that one service.
    if (entry.sharedService && input.privateLaunchAgent !== entry.agent) {
      continue
    }
    const value = selection.values[entry.variable]
    if (value !== undefined) {
      set[entry.variable] = value
    }
  }
  return { set, managedKeys, stamp: selection.stamp }
}

/** Remove every managed name, then apply the selected values. Returns the names the provider must still delete. */
export function applyAgentCredentialLaunchEnv(
  env: Record<string, string>,
  launch: AgentCredentialLaunchEnv
): string[] {
  for (const key of launch.managedKeys) {
    delete env[key]
  }
  Object.assign(env, launch.set)
  return launch.managedKeys.filter((key) => !Object.hasOwn(launch.set, key))
}

/** True when OpenCode launches must run their own server so one of them can receive a credential. */
export function hasSharedServiceAgentCredential(): boolean {
  return hasSharedServiceAgentCredentialVariable()
}

/** Delete every managed name from an environment Orca hands to a helper process or a later launch. */
export function stripManagedAgentCredentials(env: Record<string, string | undefined>): void {
  for (const variable of readManagedAgentCredentialNames()) {
    delete env[variable]
  }
}
