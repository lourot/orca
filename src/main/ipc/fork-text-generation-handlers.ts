import type { Store } from '../persistence/loading-store/store'
import type { CommitMessageAgentEnvironmentResolvers } from '../text-generation/commit-message-agent-environment'
import { registerJiraJqlGenerationHandlers } from './jira/jql-generation'
import { registerDictationCleanupHandlers } from './dictation-cleanup'

/** Fork-only agent text generation: Jira JQL from a sentence, and dictation cleanup. */
export function registerForkTextGenerationHandlers(
  store: Store,
  commitMessageAgentEnv?: CommitMessageAgentEnvironmentResolvers
): void {
  registerJiraJqlGenerationHandlers(store, commitMessageAgentEnv)
  registerDictationCleanupHandlers(store, commitMessageAgentEnv)
}
