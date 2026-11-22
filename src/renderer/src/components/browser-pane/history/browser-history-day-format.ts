import { getIntlLocale, translate } from '@/i18n/i18n'
import { startOfLocalDay } from '../../../../../shared/automation-cron-occurrence'

// Why cached per locale: the UI language can change while the app runs.
let historyFormats: {
  locale: string
  dateFormat: Intl.DateTimeFormat
  timeFormat: Intl.DateTimeFormat
} | null = null

export function getHistoryFormats(): NonNullable<typeof historyFormats> {
  const locale = getIntlLocale()
  if (historyFormats?.locale !== locale) {
    historyFormats = {
      locale,
      dateFormat: new Intl.DateTimeFormat(locale, { dateStyle: 'full' }),
      timeFormat: new Intl.DateTimeFormat(locale, { timeStyle: 'short' })
    }
  }
  return historyFormats
}

export function formatDayHeading(
  startsAt: number,
  now: number,
  dateFormat: Intl.DateTimeFormat
): string {
  const today = startOfLocalDay(now)
  if (startsAt === today) {
    return translate('browser.history.today', 'Today')
  }
  if (startsAt === startOfLocalDay(today - 1)) {
    return translate('browser.history.yesterday', 'Yesterday')
  }
  return dateFormat.format(startsAt)
}
