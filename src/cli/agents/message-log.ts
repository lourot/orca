import {
  AGENT_MESSAGE_LOG_TRANSPORTS,
  type AgentMessageLogTransport
} from '../../shared/agent-message-log-contract'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import type { CommandHandler } from '../dispatch/dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'

const OUTCOMES = ['accepted', 'refused'] as const

function oneOf<T extends string>(value: string, allowed: readonly T[], flag: string): T {
  const match = allowed.find((candidate) => candidate === value)
  if (!match) {
    throw new RuntimeClientError(
      'invalid_argument',
      `--${flag} must be one of: ${allowed.join(', ')}`
    )
  }
  return match
}

export const MESSAGE_LOG_HANDLERS: Record<string, CommandHandler> = {
  'message-log record': async ({ flags, client, cwd, json }) => {
    const terminal = getRequiredStringFlag(flags, 'terminal')
    const text = await readTextOrFileFlag(flags, cwd, 'text', true)
    const transport: AgentMessageLogTransport = oneOf(
      getRequiredStringFlag(flags, 'transport'),
      AGENT_MESSAGE_LOG_TRANSPORTS,
      'transport'
    )
    const outcome = oneOf(
      getOptionalStringFlag(flags, 'outcome') ?? 'accepted',
      OUTCOMES,
      'outcome'
    )
    const reason = getOptionalStringFlag(flags, 'reason')
    try {
      const response = await client.call<{ recorded: boolean }>('agentMessageLog.record', {
        terminal,
        text,
        transport,
        outcome,
        ...(reason ? { refusedReason: reason } : {})
      })
      printResult(response, json, (result) =>
        result.recorded ? 'Recorded.' : 'Not recorded: the message log is unavailable.'
      )
    } catch (error) {
      if (error instanceof RuntimeClientError && error.code === 'method_not_found') {
        throw new RuntimeClientError(
          'incompatible_runtime',
          'This Orca host has no message log to record into. Update Orca.'
        )
      }
      throw error
    }
  }
}
