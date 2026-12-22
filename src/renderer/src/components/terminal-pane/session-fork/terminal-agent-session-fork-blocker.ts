import { translate } from '@/i18n/i18n'
import { canForkAgentConversation } from '../../../../../shared/agent-session-fork-resume-argv'
import type { CodexForkContext } from '../../../../../shared/codex-fork-context'
import type { PreparedAgentSessionFork } from './terminal-agent-session-fork'

/** Why the full conversation cannot be forked, or null when it can. */
export function getFullConversationBlocker(
  fork: PreparedAgentSessionFork | null,
  codexForkContext: CodexForkContext | 'checking' | null
): string | null {
  if (!fork || !fork.providerSession) {
    return fork?.agent === 'claude' || fork?.agent === 'codex'
      ? translate(
          'auto.components.terminal.pane.TerminalAgentSessionForkDialog.a0bb16776b',
          'No session id captured for this pane yet.'
        )
      : translate(
          'auto.components.terminal.pane.TerminalAgentSessionForkDialog.2f95327d0a',
          'Only Claude and local Codex sessions can be forked with their full conversation.'
        )
  }
  if (fork.agent !== 'claude' && fork.agent !== 'codex') {
    return translate(
      'auto.components.terminal.pane.TerminalAgentSessionForkDialog.2f95327d0a',
      'Only Claude and local Codex sessions can be forked with their full conversation.'
    )
  }
  if (!canForkAgentConversation(fork.agent, fork.providerSession)) {
    return translate(
      'auto.components.terminal.pane.TerminalAgentSessionForkDialog.a0bb16776b',
      'No session id captured for this pane yet.'
    )
  }
  if (fork.agent === 'codex') {
    if (codexForkContext === null || codexForkContext === 'checking') {
      return translate(
        'auto.components.terminal.pane.TerminalAgentSessionForkDialog.checkingCodex',
        'Checking whether this local Codex session can be forked.'
      )
    }
    if (codexForkContext.status === 'unavailable') {
      const messageByReason = {
        'not-local': [
          'auto.components.terminal.pane.TerminalAgentSessionForkDialog.notLocalCodex',
          'Full Codex conversation forks are currently supported only for local sessions.'
        ],
        'source-account-unavailable': [
          'auto.components.terminal.pane.TerminalAgentSessionForkDialog.sourceAccountUnavailable',
          'The source Codex account context is unavailable.'
        ],
        'unsupported-cli': [
          'auto.components.terminal.pane.TerminalAgentSessionForkDialog.unsupportedCodexCli',
          'This Codex CLI does not support conversation forking yet.'
        ]
      } as const
      const [key, fallback] = messageByReason[codexForkContext.reason]
      return translate(key, fallback)
    }
  }
  if (canForkAgentConversation(fork.agent, fork.providerSession)) {
    return null
  }
  return translate(
    'auto.components.terminal.pane.TerminalAgentSessionForkDialog.a0bb16776b',
    'No session id captured for this pane yet.'
  )
}
