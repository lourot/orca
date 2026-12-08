import { z } from 'zod'
import { requiredString } from './rpc-param-primitives'
import { AGENT_MESSAGE_LOG_TRANSPORTS } from '../agent-message-log-contract'

/** A message delivered (or given up on) without `orca terminal send`, logged against its target. */
export const AgentMessageLogRecord = z.object({
  terminal: requiredString('Missing terminal handle').pipe(z.string().max(256)),
  text: requiredString('Missing message text'),
  transport: z.enum(AGENT_MESSAGE_LOG_TRANSPORTS),
  outcome: z.enum(['accepted', 'refused']),
  refusedReason: z.string().max(500).optional()
})
