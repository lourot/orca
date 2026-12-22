import type { AgentHookSource } from '../transport/agent-hook-relay'
import { readString } from '../tool-input-preview'

/** True for a Claude PermissionRequest raised in auto mode, whose dialog can time out without a hook. */
export function readClaudePromptTimesOut(
  source: AgentHookSource,
  eventName: unknown,
  hookPayload: Record<string, unknown>
): true | undefined {
  return source === 'claude' &&
    eventName === 'PermissionRequest' &&
    readString(hookPayload, 'permission_mode') === 'auto'
    ? true
    : undefined
}

/** Claude-only status fields: an auto-mode prompt's timeout, and the reported effort on the payload. */
export function claudeStatusExtras<Payload extends object>(
  source: AgentHookSource,
  eventName: unknown,
  hookPayload: Record<string, unknown>,
  providerSession: { effort?: string } | null | undefined,
  payload: Payload
): { claudePromptTimesOut?: true; payload?: Payload & { effort?: string } } {
  if (source !== 'claude') {
    return {}
  }
  return {
    claudePromptTimesOut: readClaudePromptTimesOut(source, eventName, hookPayload),
    payload: { ...payload, effort: providerSession?.effort }
  }
}
