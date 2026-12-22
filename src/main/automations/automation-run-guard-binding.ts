import type { Automation } from '../../shared/automations/automation-definition'
import type { Store } from '../persistence/loading-store/store'
import type { AutomationRunWriter } from './run-history/run-writer'
import { recordRefusedAutomationRun } from './dispatch/dispatch-refusal'
import type { AutomationRunTargetResult } from './ownership/run-target-resolution'
import {
  recordManualRunRefusal,
  recordScheduledOccurrenceRefusal,
  type AutomationSessionProbes
} from './automation-run-guards'

type ScheduledOccurrence = Pick<
  Parameters<typeof recordScheduledOccurrenceRefusal>[0],
  'automation' | 'target' | 'scheduledFor' | 'now'
>

export type AutomationRunGuardProbes = AutomationSessionProbes

/** The fork's run guards bound to one service's store, run writer and session probes. */
export function createAutomationRunGuards(
  store: Store,
  runs: AutomationRunWriter,
  { isRunSessionOpen, isWorkspaceAgentOpen }: AutomationRunGuardProbes
) {
  return {
    /** Records and returns the refused run when a manual run must not start; null lets it start. */
    refuseManualRun: (automation: Automation, now: number) =>
      recordManualRunRefusal(runs, store, automation, now, isRunSessionOpen),
    /** True when the occurrence was recorded as skipped and must not dispatch. */
    refuseScheduledOccurrence: (
      occurrence: ScheduledOccurrence,
      canDispatch: (target: AutomationRunTargetResult) => boolean
    ) =>
      recordScheduledOccurrenceRefusal({
        ...occurrence,
        canDispatch: canDispatch(occurrence.target),
        store,
        runs,
        isRunSessionOpen,
        isWorkspaceAgentOpen
      }),
    /** Upstream's refused-run record, bound here so the service stays under its line cap. */
    recordRefusedRun: async (automationId: string, allowRemoteHostScheduling: boolean) => {
      const automation = store.listAutomations().find((entry) => entry.id === automationId)
      if (automation) {
        await recordRefusedAutomationRun({ store, runs, automation, allowRemoteHostScheduling })
      }
    }
  }
}
