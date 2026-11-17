import type { Automation } from '../../../../shared/automations-types'
import { translate } from '@/i18n/i18n'

/** The Session summary for an automation's detail view. */
export function automationSessionModeLabel(
  automation: Pick<
    Automation,
    'reuseSession' | 'skipWhileSessionOpen' | 'skipWhileAgentOpen' | 'keepSessionOpen'
  >
): string {
  if (automation.reuseSession) {
    return translate(
      'auto.components.automations.AutomationDetail.reuseLiveSession',
      'Reuse live session'
    )
  }
  if (automation.skipWhileSessionOpen) {
    return translate(
      'auto.components.automations.AutomationDetail.skipWhileSessionOpen',
      'Skip while its own session is open'
    )
  }
  if (automation.skipWhileAgentOpen) {
    return translate(
      'auto.components.automations.AutomationDetail.skipWhileAgentOpen',
      'Skip while any agent is open'
    )
  }
  return automation.keepSessionOpen
    ? translate(
        'auto.components.automations.AutomationDetail.freshEachRunKeptOpen',
        'Fresh each run, left open'
      )
    : translate('auto.components.automations.AutomationDetail.freshEachRun', 'Fresh each run')
}
