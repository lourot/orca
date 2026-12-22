import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

/** Formats a grace or cooldown window; `zeroLabel` names the disabled state. */
export function formatMinutesWindow(
  minutes: number,
  zeroLabel: string,
  t: Translate = translate
): string {
  if (minutes <= 0) {
    return zeroLabel
  }
  if (minutes < 60) {
    return t('auto.components.automations.AutomationDetail.graceMinutes', '{{count}} minutes', {
      count: minutes,
      defaultValue_one: '{{count}} minute'
    })
  }
  const hours = minutes / 60
  return t('auto.components.automations.AutomationDetail.graceHours', '{{count}} hours', {
    count: hours,
    defaultValue_one: '{{count}} hour'
  })
}
