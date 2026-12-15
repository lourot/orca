import {
  normalizeAgentModelOptionChoices,
  type AgentChoicePatch,
  type AgentLaunchChoices
} from './agent-launch-choices'
import { sourceControlActionOptions } from '../../source-control/ai/recipes/source-control-action-options'
import type { TuiAgent } from '../catalog/tui-agent'

/** Applies one edit to an agent's automation default; model and effort form a pair, so no effort without a model. */
export function automationLaunchChoiceUpdates(
  current: AgentLaunchChoices | undefined,
  agent: TuiAgent,
  patch: AgentChoicePatch
): { automationAgentLaunchChoices: AgentLaunchChoices } {
  if (patch.permissionMode !== undefined) {
    throw new Error('Automation defaults hold only a model and effort')
  }
  const next: AgentLaunchChoices = { ...current }
  if (patch.model === null) {
    delete next[agent]
    return { automationAgentLaunchChoices: next }
  }
  const model = patch.model?.trim() || next[agent]?.model
  if (!model) {
    throw new Error('Choose an automation model first')
  }
  const options: Record<string, string> = { ...next[agent]?.options }
  for (const [key, value] of Object.entries(patch.options ?? {})) {
    if (value === null) {
      delete options[key]
    } else {
      options[key] = value
    }
  }
  if (patch.model !== undefined) {
    const offered = sourceControlActionOptions(agent, model)
    for (const [key, value] of Object.entries(options)) {
      const option = offered.find((entry) => entry.option.id === key)?.option
      if (
        !option ||
        (option.kind.type === 'select' &&
          !option.kind.choices.some((choice) => choice.value === value))
      ) {
        delete options[key]
      }
    }
  }
  const normalized = normalizeAgentModelOptionChoices({ model, options })
  if (!normalized?.model) {
    throw new Error('Automation model is invalid')
  }
  next[agent] = normalized
  return { automationAgentLaunchChoices: next }
}
