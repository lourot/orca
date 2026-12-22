import type { Automation } from '../../../../shared/automations/automation-definition'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

/** The Session summary for an automation's detail view. */
export function automationSessionModeLabel(
  automation: Pick<
    Automation,
    'reuseSession' | 'skipWhileSessionOpen' | 'skipWhileAgentOpen' | 'keepSessionOpen'
  >,
  t: Translate = translate
): string {
  if (automation.reuseSession) {
    return t('auto.components.automations.AutomationDetail.reuseLiveSession', 'Reuse live session')
  }
  if (automation.skipWhileSessionOpen) {
    return t(
      'auto.components.automations.AutomationDetail.skipWhileSessionOpen',
      'Skip while its own session is open'
    )
  }
  if (automation.skipWhileAgentOpen) {
    return t(
      'auto.components.automations.AutomationDetail.skipWhileAgentOpen',
      'Skip while any agent is open'
    )
  }
  return automation.keepSessionOpen
    ? t(
        'auto.components.automations.AutomationDetail.freshEachRunKeptOpen',
        'Fresh each run, left open'
      )
    : t('auto.components.automations.AutomationDetail.freshEachRun', 'Fresh each run')
}
