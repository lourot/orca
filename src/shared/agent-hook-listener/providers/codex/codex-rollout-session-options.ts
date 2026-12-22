import { readAgentEffortLevel } from '../../../agent-launch/choices/agent-effort-level'
import { record, type JsonRecord } from './codex-rollout-jsonl-format'

/** Read settings from this rollout only; a child's settings never describe its parent. */
export function readCodexRolloutSessionOptions(
  records: JsonRecord[],
  previous: { model?: string; effort?: string } = {}
): { model?: string; effort?: string } {
  let { model, effort } = previous
  for (const item of records) {
    const payload = record(item.payload)
    const settings =
      item.type === 'turn_context'
        ? payload
        : item.type === 'event_msg' && payload?.type === 'thread_settings_applied'
          ? record(payload.thread_settings)
          : undefined
    if (!settings) {
      continue
    }
    const value = typeof settings.model === 'string' ? settings.model.trim() : ''
    if (value && value !== model) {
      effort = undefined
    }
    if (value) {
      model = value
    }
    const effortKey = item.type === 'turn_context' ? 'effort' : 'reasoning_effort'
    if (effortKey in settings) {
      effort = readAgentEffortLevel(settings[effortKey])
    }
  }
  return { model, effort }
}
