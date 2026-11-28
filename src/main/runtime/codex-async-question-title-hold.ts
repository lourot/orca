import type { AgentStatusEntry } from '../../shared/agent-status/contracts/agent-status-types'
import { agentStatusAuthorityObservedAt } from '../../shared/agent-status/contracts/agent-status-freshness'
import { CODEX_ASYNC_QUESTION_TOOL } from '../../shared/codex-async-question-input'
import type { RuntimePtyWorktreeRecord } from './runtime-terminal-state-records'

/** Codex's working title does not settle a question reported by its current process. */
export function codexAsyncQuestionOutlivesWorkingTitle(
  status: AgentStatusEntry,
  pty: RuntimePtyWorktreeRecord
): boolean {
  return (
    status.agentType === 'codex' &&
    status.state === 'waiting' &&
    status.restoredUnconfirmed !== true &&
    status.toolName === CODEX_ASYNC_QUESTION_TOOL &&
    status.interactivePrompt != null &&
    pty.lastAgentStatus === 'working' &&
    agentStatusAuthorityObservedAt(status) > (pty.providerGenerationResetAtEpochMs ?? 0)
  )
}
