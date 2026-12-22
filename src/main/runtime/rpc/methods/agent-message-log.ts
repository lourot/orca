import { getAgentMessageLog } from '../../../agent-message-log/agent-message-log'
import {
  AGENT_MESSAGE_LOG_LIST_MAX,
  AGENT_MESSAGE_LOG_RETENTION_DAYS,
  type AgentMessageLogLatestResult,
  type AgentMessageLogListResult
} from '../../../../shared/agent-message-log-contract'
import { AgentMessageLogRecord } from '../../../../shared/rpc-contract/agent-message-log-params'
import { defineMethod } from '../core'
import { assertTerminalSendTextWithinLimit } from './terminal/terminal-input-delivery'
import { findMessageLogTarget, messageLogTargetFields } from './terminal/terminal-send-message-log'

export const AGENT_MESSAGE_LOG_METHODS = [
  defineMethod({
    name: 'agentMessageLog.latest',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (): Promise<AgentMessageLogLatestResult> => {
      const log = getAgentMessageLog()
      if (!log) {
        throw new Error('Message log is unavailable')
      }
      return { latest: log.latest() }
    }
  }),
  defineMethod({
    name: 'agentMessageLog.list',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (): Promise<AgentMessageLogListResult> => ({
      entries: getAgentMessageLog()?.list(AGENT_MESSAGE_LOG_LIST_MAX) ?? [],
      retentionDays: AGENT_MESSAGE_LOG_RETENTION_DAYS
    })
  }),
  defineMethod({
    name: 'agentMessageLog.record',
    permission: 'workspace',
    share: 'not-shared',
    params: AgentMessageLogRecord,
    handler: async (params, { runtime }): Promise<{ recorded: boolean }> => {
      // Same cap as a typed send, so a recorded message cannot outgrow one.
      await assertTerminalSendTextWithinLimit(params.text)
      const log = getAgentMessageLog()
      if (!log) {
        return { recorded: false }
      }
      const target = await findMessageLogTarget(runtime, params.terminal)
      const recorded = log.insert({
        sentAt: Date.now(),
        text: params.text,
        outcome: params.outcome,
        refusedReason: params.outcome === 'refused' ? (params.refusedReason ?? null) : null,
        targetHandle: params.terminal,
        transport: params.transport,
        ...messageLogTargetFields(target)
      })
      return { recorded }
    }
  })
]
