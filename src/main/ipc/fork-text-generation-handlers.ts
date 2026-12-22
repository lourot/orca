import type { Store } from '../persistence/loading-store/store'
import type { CommitMessageAgentEnvironmentResolvers } from '../text-generation/execution/commit-message-agent-environment'
import { registerJiraJqlGenerationHandlers } from './jira/jql-generation'

/** Fork-only agent text generation: Jira JQL from a sentence. */
export function registerForkTextGenerationHandlers(
  store: Store,
  commitMessageAgentEnv?: CommitMessageAgentEnvironmentResolvers
): void {
  registerJiraJqlGenerationHandlers(store, commitMessageAgentEnv)
}
