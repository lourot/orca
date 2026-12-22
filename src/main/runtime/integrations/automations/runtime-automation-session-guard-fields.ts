import type { RuntimeAutomationCreateInput } from './runtime-automation-run-context'

/** Session reuse and run-guard fields a new automation copies from its create request. */
export function automationSessionAndGuardFields(input: RuntimeAutomationCreateInput) {
  return {
    reuseSession: input.reuseSession,
    skipWhileSessionOpen: input.skipWhileSessionOpen,
    skipWhileAgentOpen: input.skipWhileAgentOpen,
    keepSessionOpen: input.keepSessionOpen,
    missedRunGraceMinutes: input.missedRunGraceMinutes,
    minMinutesSinceLastRun: input.minMinutesSinceLastRun,
    skipWhileRunActive: input.skipWhileRunActive
  }
}
