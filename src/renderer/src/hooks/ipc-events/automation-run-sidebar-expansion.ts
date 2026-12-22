import { useAppStore } from '@/store'
import {
  AUTOMATIONS_CHANGED_EVENT,
  automationsChangedWindowDetail,
  type AutomationsChangedWindowDetail
} from '@/components/automations/events/automations-changed-window-event'
import { expandSidebarGroupsForWorkspace } from '@/lib/expand-sidebar-groups-for-workspace'
import { ownerKey } from '../../../../shared/automations/ownership/automation-owner-key'
import {
  resolveStartedAutomationWorkspace,
  type StartedAutomationWorkspace
} from './automation-started-workspace-resolution'

// Decoration only: evicting an entry skips one sidebar expansion, never a run.
const MAX_TRACKED_STARTS = 256

function rememberBounded<V>(map: Map<string, V>, key: string, value: V): void {
  map.delete(key)
  map.set(key, value)
  if (map.size > MAX_TRACKED_STARTS) {
    map.delete(map.keys().next().value ?? '')
  }
}

/** Accepts only a well-formed start delivered with the authority that published it. */
function readStartedRun(detail: AutomationsChangedWindowDetail): StartedAutomationWorkspace | null {
  const { startedRun, startedRunAuthority } = detail
  if (
    !startedRun ||
    !startedRunAuthority ||
    typeof startedRun.runId !== 'string' ||
    typeof startedRun.workspaceId !== 'string' ||
    !startedRun.workspaceId ||
    typeof startedRun.owner?.selector?.kind !== 'string'
  ) {
    return null
  }
  return { startedRun, authority: startedRunAuthority }
}

function startKey(start: StartedAutomationWorkspace): string {
  const selector = start.startedRun.owner.selector
  const owner =
    selector.kind === 'ssh'
      ? ownerKey({ authority: start.authority, selector })
      : ownerKey({ authority: start.authority, selector: { kind: 'self' } })
  return `${owner}\0${start.startedRun.runId}`
}

/**
 * Expands the collapsed project folders holding a workspace an automation run just started in,
 * on whichever host owns it. Expand only: it never activates, scrolls or changes selection, and a
 * failure here never touches the run. Starts whose workspace row has not arrived yet wait for the
 * store; stale or ambiguous owners are dropped.
 */
export function registerAutomationRunSidebarExpansion(): () => void {
  const pending = new Map<string, StartedAutomationWorkspace>()
  const seen = new Map<string, true>()

  const attempt = (key: string, start: StartedAutomationWorkspace): void => {
    const state = useAppStore.getState()
    if (state.settings?.expandProjectOnAutomationStart === false) {
      pending.delete(key)
      return
    }
    const resolution = resolveStartedAutomationWorkspace(state, start)
    if (resolution.kind === 'waiting') {
      return
    }
    pending.delete(key)
    if (resolution.kind === 'discarded') {
      return
    }
    try {
      expandSidebarGroupsForWorkspace(resolution.worktree, resolution.hostId)
      rememberBounded(seen, key, true)
    } catch (error) {
      // Warn, not error: the run dispatched fine, only the decoration failed.
      console.warn(
        `Could not expand the project for automation run ${start.startedRun.runId}:`,
        error
      )
    }
  }

  const onChanged = (event: Event): void => {
    const start = readStartedRun(automationsChangedWindowDetail(event))
    if (!start) {
      return
    }
    const key = startKey(start)
    if (seen.has(key) || pending.has(key)) {
      return
    }
    rememberBounded(pending, key, start)
    attempt(key, start)
  }

  window.addEventListener(AUTOMATIONS_CHANGED_EVENT, onChanged)
  const unsubscribeStore = useAppStore.subscribe(() => {
    for (const [key, start] of pending) {
      attempt(key, start)
    }
  })
  return () => {
    window.removeEventListener(AUTOMATIONS_CHANGED_EVENT, onChanged)
    unsubscribeStore()
    pending.clear()
    seen.clear()
  }
}
