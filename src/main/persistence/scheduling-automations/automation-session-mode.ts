import type {
  Automation,
  AutomationUpdateInput,
  AutomationWorkspaceMode
} from '../../../shared/automations/automation-definition'

const SESSION_MODES = ['reuseSession', 'skipWhileSessionOpen', 'skipWhileAgentOpen'] as const
type SessionModeFlags = Record<(typeof SESSION_MODES)[number], boolean>

/**
 * Reuse, skip-if-own and skip-if-any are one exclusive choice: requesting one clears the others.
 * Reuse and skip-if-any need a fixed workspace, so they are off with a new workspace per run.
 */
export function resolveAutomationSessionMode(
  workspaceMode: AutomationWorkspaceMode,
  requested: Pick<AutomationUpdateInput, (typeof SESSION_MODES)[number]>,
  current: Partial<Pick<Automation, (typeof SESSION_MODES)[number]>>
): SessionModeFlags {
  const chosen = SESSION_MODES.filter((mode) => requested[mode] === true)
  if (chosen.length > 1) {
    throw new Error('Choose only one of session reuse, skip-if-own and skip-if-any.')
  }
  // A save that names any mode states the whole choice: an older client that knows only some
  // flags saves Fresh by clearing those, and must not leave a mode it cannot show switched on.
  const namesMode = SESSION_MODES.some((mode) => requested[mode] !== undefined)
  const resolve = (mode: (typeof SESSION_MODES)[number]): boolean =>
    chosen.length === 1
      ? chosen[0] === mode
      : namesMode
        ? (requested[mode] ?? false)
        : (current[mode] ?? false)
  return {
    reuseSession: workspaceMode === 'existing' && resolve('reuseSession'),
    skipWhileSessionOpen: resolve('skipWhileSessionOpen'),
    skipWhileAgentOpen: workspaceMode === 'existing' && resolve('skipWhileAgentOpen')
  }
}

/** A new automation's session fields: the resolved mode, with flags that are off left absent. */
export function createdAutomationSessionFields(
  input: Pick<AutomationUpdateInput, (typeof SESSION_MODES)[number] | 'keepSessionOpen'> & {
    workspaceMode: AutomationWorkspaceMode
  }
): Pick<
  Automation,
  'reuseSession' | 'skipWhileSessionOpen' | 'skipWhileAgentOpen' | 'keepSessionOpen'
> {
  const mode = resolveAutomationSessionMode(input.workspaceMode, input, { reuseSession: false })
  return {
    reuseSession: mode.reuseSession,
    ...(mode.skipWhileSessionOpen ? { skipWhileSessionOpen: true } : {}),
    ...(mode.skipWhileAgentOpen ? { skipWhileAgentOpen: true } : {}),
    ...(input.keepSessionOpen ? { keepSessionOpen: true } : {})
  }
}

const OMITTED_WHEN_FALSE = [
  'skipWhileSessionOpen',
  'skipWhileAgentOpen',
  'keepSessionOpen'
] as const

/** Drops session flags that are off, so a stored record keeps "absent means off" for older clients. */
export function omitFalseSessionFlags(
  record: Partial<Record<(typeof OMITTED_WHEN_FALSE)[number], boolean>>
): void {
  for (const flag of OMITTED_WHEN_FALSE) {
    if (!record[flag]) {
      delete record[flag]
    }
  }
}

/** Run-guard defaults for a new automation: cooldown off, overlap guard on unless explicitly false. */
export function createdAutomationRunGuardFields(
  input: Pick<AutomationUpdateInput, 'minMinutesSinceLastRun' | 'skipWhileRunActive'>
): Pick<Automation, 'minMinutesSinceLastRun' | 'skipWhileRunActive'> {
  return {
    minMinutesSinceLastRun: input.minMinutesSinceLastRun ?? 0,
    skipWhileRunActive: input.skipWhileRunActive ?? true
  }
}
