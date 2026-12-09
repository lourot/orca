import type { Automation } from '../../shared/automations/automation-definition'
import type { Store } from '../persistence/loading-store/store'
import type { AutomationRunWriter } from './automation-run-writer'
import {
  recordManualRunRefusal,
  recordScheduledOccurrenceRefusal,
  type AutomationSessionProbes
} from './automation-run-guards'

type ScheduledOccurrence = Pick<
  Parameters<typeof recordScheduledOccurrenceRefusal>[0],
  'automation' | 'target' | 'canDispatch' | 'scheduledFor' | 'now'
>

export type AutomationRunGuardProbes = AutomationSessionProbes & {
  /** True while the host is in a dark (maintenance) wake that sleeps again before an agent can work. */
  isDarkWake?: () => Promise<boolean>
}

/** The fork's run guards bound to one service's store, run writer and session probes. */
export function createAutomationRunGuards(
  store: Store,
  runs: AutomationRunWriter,
  { isRunSessionOpen, isWorkspaceAgentOpen, isDarkWake }: AutomationRunGuardProbes
) {
  return {
    /** A dark wake sleeps again within seconds and freezes the agent mid-turn. Due runs keep their
     *  `nextRunAt`, so the first tick of the full wake applies the missed-run grace to them. */
    defersDueRuns: async (automations: readonly Automation[], now: number): Promise<boolean> => {
      const due = automations.some(
        (automation) => automation.enabled && automation.nextRunAt <= now
      )
      if (!isDarkWake || !due || !(await isDarkWake())) {
        return false
      }
      console.info('[automations] deferring due runs: the system is in a dark wake')
      return true
    },
    /** Records and returns the refused run when a manual run must not start; null lets it start. */
    refuseManualRun: (automation: Automation, now: number) =>
      recordManualRunRefusal(runs, store, automation, now, isRunSessionOpen),
    /** True when the occurrence was recorded as skipped and must not dispatch. */
    refuseScheduledOccurrence: (occurrence: ScheduledOccurrence) =>
      recordScheduledOccurrenceRefusal({
        ...occurrence,
        store,
        runs,
        isRunSessionOpen,
        isWorkspaceAgentOpen
      })
  }
}
