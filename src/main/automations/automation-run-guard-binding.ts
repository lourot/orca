import type { Automation } from '../../shared/automations-types'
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

/** The fork's run guards bound to one service's store, run writer and session probes. */
export function createAutomationRunGuards(
  store: Store,
  runs: AutomationRunWriter,
  { isRunSessionOpen, isWorkspaceAgentOpen }: AutomationSessionProbes
) {
  return {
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
