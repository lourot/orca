import type { AutomationLaunchSetup } from './automation-launch-types'
import type { Automation } from '../automation-definition'
import type {
  AgentLaunchChoices,
  AgentModelOptionChoices
} from '../../agent-launch/choices/agent-launch-choices'
import { automationCanonicalLaunchSetup } from './automation-canonical-launch-setup'
import { automationArgumentChoices } from './automation-launch-choices'
import {
  hasExtraAgentArgs,
  parseExtraAgentArgs
} from '../../agent-launch/startup/automation-extra-agent-args'
import { removeOverriddenAgentSessionArgs } from '../../agent-session/options/launch/agent-session-option-launch'
import {
  quoteStartupArg,
  tokenizeStartupCommand
} from '../../agent-launch/startup/tui-agent-startup-shell'
import type { TuiAgent } from '../../agent-launch/catalog/tui-agent'

/**
 * The host's automation default for this job, or undefined when the job picks its own model or
 * effort: model and effort apply as a pair, so any job choice of either skips the whole default.
 */
export function automationDefaultLaunchChoices(
  automation: Pick<Automation, 'agentId'> &
    AutomationLaunchSetup & { launchSetup?: AutomationLaunchSetup },
  defaults: AgentLaunchChoices | undefined
): AgentModelOptionChoices | undefined {
  const agent = automation.agentId
  const fallback = defaults?.[agent]
  if (!fallback?.model) {
    return undefined
  }
  const setup = automationCanonicalLaunchSetup(automation)
  const pairKeys = new Set(['model', 'effort', ...Object.keys(fallback.options ?? {})])
  const preferences = setup.launchPreferences
  if (
    preferences?.model ||
    Object.keys(preferences?.options ?? {}).some((key) => pairKeys.has(key))
  ) {
    return undefined
  }
  if (hasExtraAgentArgs(setup.extraAgentArgs)) {
    const extras = parseExtraAgentArgs({ agent, extraAgentArgs: setup.extraAgentArgs })
    if (extras.ok && (extras.kinds.has('model') || extras.kinds.has('effort'))) {
      return undefined
    }
  }
  if (
    typeof setup.agentArgs === 'string' &&
    automationArgumentChoices(agent, setup.agentArgs).recognized.some((entry) =>
      pairKeys.has(entry.key)
    )
  ) {
    return undefined
  }
  return fallback
}

/** Session-option values for a resolved default, in the shape launches take. */
export function automationDefaultSessionValues(
  choices: AgentModelOptionChoices
): Record<string, string> {
  return { ...choices.options, ...(choices.model ? { model: choices.model } : {}) }
}

/** Arguments text as a launch under this default runs it: the flags the default overrides removed. */
export function automationDefaultArguments(
  agent: TuiAgent,
  args: string,
  choices: AgentModelOptionChoices
): string {
  const parsed = tokenizeStartupCommand(args, 'posix')
  if (!parsed.ok) {
    return args
  }
  const kept = removeOverriddenAgentSessionArgs(
    agent,
    automationDefaultSessionValues(choices),
    parsed.tokens
  )
  return kept.length === parsed.tokens.length
    ? args
    : kept
        .map((token) =>
          /^[A-Za-z0-9_./:=@-]+$/.test(token) ? token : quoteStartupArg(token, 'posix')
        )
        .join(' ')
}
