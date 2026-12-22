import type {
  Automation,
  AutomationUpdateInput
} from '../../../../shared/automations/automation-definition'
import type { AutomationDraft } from './authoring/AutomationEditorDialog'

type GuardDraft = Pick<
  AutomationDraft,
  | 'workspaceMode'
  | 'reuseSession'
  | 'skipWhileSessionOpen'
  | 'skipWhileAgentOpen'
  | 'keepSessionOpen'
  | 'minMinutesSinceLastRun'
  | 'skipWhileRunActive'
>
type GuardFields = Required<
  Pick<
    AutomationUpdateInput,
    | 'missedRunGraceMinutes'
    | 'skipWhileSessionOpen'
    | 'skipWhileAgentOpen'
    | 'keepSessionOpen'
    | 'minMinutesSinceLastRun'
    | 'skipWhileRunActive'
  >
>

/** The run guards as the draft states them (reuse turns the skips off), with the missed-run grace. */
function draftGuardFields(draft: GuardDraft, missedRunGraceMinutes: number): GuardFields {
  const rawCooldown = Number(draft.minMinutesSinceLastRun)
  return {
    missedRunGraceMinutes,
    skipWhileSessionOpen: draft.skipWhileSessionOpen && !draft.reuseSession,
    skipWhileAgentOpen:
      draft.workspaceMode === 'existing' && draft.skipWhileAgentOpen && !draft.reuseSession,
    keepSessionOpen: draft.keepSessionOpen,
    minMinutesSinceLastRun: Number.isFinite(rawCooldown) ? Math.max(0, rawCooldown) : 0,
    skipWhileRunActive: draft.skipWhileRunActive
  }
}

/** Guard fields an edit sends: each goes out when any draft field it is derived from was edited. */
export function editedAutomationGuardUpdates(
  draft: GuardDraft,
  edited: (key: keyof GuardDraft | 'missedRunGraceMinutes') => boolean,
  missedRunGraceMinutes: number
): Partial<GuardFields> {
  const fields = draftGuardFields(draft, missedRunGraceMinutes)
  const reuseEdited = edited('reuseSession')
  return {
    ...(edited('missedRunGraceMinutes') ? { missedRunGraceMinutes } : {}),
    ...(edited('skipWhileSessionOpen') || reuseEdited
      ? { skipWhileSessionOpen: fields.skipWhileSessionOpen }
      : {}),
    ...(edited('skipWhileAgentOpen') || reuseEdited || edited('workspaceMode')
      ? { skipWhileAgentOpen: fields.skipWhileAgentOpen }
      : {}),
    ...(edited('keepSessionOpen') ? { keepSessionOpen: fields.keepSessionOpen } : {}),
    ...(edited('minMinutesSinceLastRun')
      ? { minMinutesSinceLastRun: fields.minMinutesSinceLastRun }
      : {}),
    ...(edited('skipWhileRunActive') ? { skipWhileRunActive: fields.skipWhileRunActive } : {})
  }
}

/** Guard fields for a create: the automation being moved keeps its own, a new one takes the draft's. */
export function automationGuardCreateFields(
  currentAutomation: Automation | null | undefined,
  draft: GuardDraft,
  missedRunGraceMinutes: number
): Partial<GuardFields> {
  if (!currentAutomation) {
    return draftGuardFields(draft, missedRunGraceMinutes)
  }
  return {
    missedRunGraceMinutes: currentAutomation.missedRunGraceMinutes,
    skipWhileSessionOpen: currentAutomation.skipWhileSessionOpen,
    skipWhileAgentOpen: currentAutomation.skipWhileAgentOpen,
    keepSessionOpen: currentAutomation.keepSessionOpen,
    minMinutesSinceLastRun: currentAutomation.minMinutesSinceLastRun,
    skipWhileRunActive: currentAutomation.skipWhileRunActive
  }
}
