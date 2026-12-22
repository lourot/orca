import type { Store } from '../persistence/loading-store/store'
import type { AutomationStartedRun } from '../../shared/remote-runtime/session-graph/runtime-client-events'
import type { AutomationRun } from '../../shared/automations/history/automation-run'
import type { AutomationOwnerPrecondition } from '../../shared/automations/ownership/automation-owner-precondition'

// Decoration only: eviction drops a sidebar expansion, never a persisted run.
const MAX_PENDING_STARTED_RUNS = 256

type PriorRun = {
  runId: string
  automationId: string | null
  status: AutomationRun['status'] | null
  owner: AutomationOwnerPrecondition | null
}

function sameOwner(a: AutomationOwnerPrecondition, b: AutomationOwnerPrecondition | null): boolean {
  return b !== null && JSON.stringify(a.selector) === JSON.stringify(b.selector)
}

/**
 * Stages the one sidebar decoration a run earns when it first reaches `dispatched`, and releases
 * it only after the durable flush succeeded. A failed flush keeps it for a same-process retry; a
 * later non-dispatched write or an owner change drops it. A restart replays nothing.
 */
export function createStartedRunDecorations(
  store: Pick<Store, 'listAutomationRuns' | 'automationOwnerPrecondition'>
) {
  const pending = new Map<string, AutomationStartedRun>()

  const ownerOf = (automationId: string): AutomationOwnerPrecondition | null => {
    try {
      return store.automationOwnerPrecondition(automationId)
    } catch (error) {
      console.warn(
        '[automations] could not read a run owner for sidebar expansion:',
        error instanceof Error ? error.message : String(error)
      )
      return null
    }
  }

  return {
    capturePrior(runId: string): PriorRun {
      const row = store.listAutomationRuns().find((entry) => entry.id === runId)
      return {
        runId,
        automationId: row?.automationId ?? null,
        status: row?.status ?? null,
        owner: row ? ownerOf(row.automationId) : null
      }
    },

    stage(prior: PriorRun | null, run: AutomationRun): void {
      if (run.status !== 'dispatched') {
        pending.delete(run.id)
        return
      }
      if (!prior) {
        return
      }
      const owner = prior.owner
      if (
        prior.status === 'dispatched' ||
        !run.workspaceId ||
        !owner ||
        owner.selector.kind === 'orphan'
      ) {
        return
      }
      pending.delete(run.id)
      pending.set(run.id, { runId: run.id, workspaceId: run.workspaceId, owner })
      if (pending.size > MAX_PENDING_STARTED_RUNS) {
        pending.delete(pending.keys().next().value ?? '')
      }
    },

    /** Only dispatched acknowledgements consume a start; older writes may finish after it is staged. */
    take(run: AutomationRun): AutomationStartedRun | undefined {
      const start = pending.get(run.id)
      if (!start || run.status !== 'dispatched') {
        return undefined
      }
      pending.delete(run.id)
      return sameOwner(start.owner, ownerOf(run.automationId)) ? start : undefined
    }
  }
}
