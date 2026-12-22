import { resolveOwner } from '@/lib/workspace/ownership/resolve-owner'
import { toRuntimeExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { isResumableTuiAgent } from '../../../../../shared/agent-session/lifecycle/agent-session-resume'
import { getAgentForkResumeArgv } from '../../../../../shared/agent-session-fork-resume-argv'
import type { PreparedAgentSessionFork } from './terminal-agent-session-fork'

/** CLI arguments that resume the source conversation into a fresh copy, or null
 *  when this fork is a scrollback capture. */
export function getForkResumeAgentArgs(fork: PreparedAgentSessionFork): string | null {
  if (fork.mode !== 'full-conversation' || !fork.agent || !isResumableTuiAgent(fork.agent)) {
    return null
  }
  const argv = fork.providerSession
    ? getAgentForkResumeArgv(fork.agent, fork.providerSession)
    : null
  // Safe to join bare: the launcher re-quotes every word for the target shell,
  // and getAgentForkResumeArgv only returns ids that survive being re-split.
  return argv ? argv.slice(1).join(' ') : null
}

export function hasForkLaunchContext(fork: PreparedAgentSessionFork): boolean {
  return fork.agent !== 'codex' || fork.codexForkContext?.status === 'available'
}

/** The transport that owns the source: its server, else where this app reaches it (local or SSH). */
export function forkCreationHostId(
  state: Parameters<typeof resolveOwner>[0],
  worktreeId: string
): ExecutionHostId | undefined {
  const owner = resolveOwner(state, { workspaceId: worktreeId })
  if (owner.kind !== 'resolved') {
    return undefined
  }
  const { endpoint, at } = owner.owner
  return endpoint.kind === 'environment' ? toRuntimeExecutionHostId(endpoint.environmentId) : at
}
