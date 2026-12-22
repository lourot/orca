import type { AppState } from '@/store/types'
import type { AutomationsChangedEvent } from '../../../shared/remote-runtime/session-graph/runtime-client-events'
import { automationRuntimePairingRevision } from '@/components/automations/hosts/automation-authority-identity'
import type { AutomationsChangedWindowDetail } from '../components/automations/events/automations-changed-window-event'

/**
 * A paired runtime's automationsChanged as a window detail. Call it inside the accepted stream
 * callback, after its generation checks: the start's authority is stamped from this channel and
 * the pairing revision saved now, never reconstructed later from the focused environment.
 */
export function runtimeAutomationsChangedDetail(
  environmentId: string,
  event: AutomationsChangedEvent,
  state: Pick<AppState, 'runtimeEnvironments'>
): AutomationsChangedWindowDetail {
  return {
    environmentId,
    ...(event.selector ? { selector: event.selector } : {}),
    ...(event.reason ? { reason: event.reason } : {}),
    ...(event.startedRun
      ? {
          startedRun: event.startedRun,
          startedRunAuthority: {
            kind: 'runtime',
            environmentId,
            pairingRevision: automationRuntimePairingRevision(
              state.runtimeEnvironments ?? [],
              environmentId
            )
          }
        }
      : {})
  }
}
