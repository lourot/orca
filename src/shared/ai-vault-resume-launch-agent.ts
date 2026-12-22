import type { AiVaultAgent } from './ai-vault/contracts/ai-vault-types'
import type {
  AiVaultResumeCommandSession,
  AiVaultResumeStartupArgs
} from './ai-vault/resume/ai-vault-resume-startup'
import { isOpenCodeV2DatabaseName } from './agent-session/lifecycle/provider-handles/opencode-database-name'

/**
 * The agent a local resume launches. Stable OpenCode 2.x installs only `opencode`, yet its
 * migrated chats list as `opencode2`, the beta binary's kind; a beta store (`opencode-next.db`)
 * or a detected `opencode2` keeps the row's agent. Unknown detection keeps it too.
 */
export function resolveAiVaultResumeLaunchAgent(
  session: Pick<AiVaultResumeCommandSession, 'agent' | 'filePath'>,
  detectedAgentIds: readonly string[] | null | undefined
): AiVaultAgent {
  if (
    session.agent !== 'opencode2' ||
    !detectedAgentIds ||
    detectedAgentIds.includes('opencode2')
  ) {
    return session.agent
  }
  const databaseName = session.filePath?.split(/[\\/]/).at(-1) ?? ''
  return isOpenCodeV2DatabaseName(databaseName) ? session.agent : 'opencode'
}

export type AiVaultResumeDetectedAgents = {
  /** The host's detected agents; absent keeps the row's agent. */
  detectedAgentIds?: readonly string[] | null
}

/** A local resume's arguments, with the host's detected agents that pick the launched agent. */
export type AiVaultLocalResumeStartupArgs = AiVaultResumeStartupArgs & AiVaultResumeDetectedAgents

/** The session as it launches, and the `agent` override a startup reports when that differs. */
export function resolveAiVaultResumeLaunch<Session extends AiVaultResumeCommandSession>(
  args: { session: Session } & AiVaultResumeDetectedAgents
): { session: Session; launchedAs: { agent?: AiVaultAgent } } {
  const agent = resolveAiVaultResumeLaunchAgent(args.session, args.detectedAgentIds)
  return {
    session: { ...args.session, agent },
    launchedAs: agent === args.session.agent ? {} : { agent }
  }
}
