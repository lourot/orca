import type { AgentLaunchChoices } from '../../../shared/agent-launch/choices/agent-launch-choices'

type LaunchDefaultsRuntime = {
  requireStore?: () => { getSettings(): { automationAgentLaunchChoices?: AgentLaunchChoices } }
}

/** The per-agent automation defaults, or none while no store is attached (defaults are optional). */
export function readAutomationLaunchDefaultSettings(
  runtime: LaunchDefaultsRuntime
): AgentLaunchChoices | undefined {
  try {
    return runtime.requireStore?.().getSettings().automationAgentLaunchChoices
  } catch {
    // requireStore throws before a store is attached; a launch then runs without defaults.
    return undefined
  }
}
