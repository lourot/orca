import { Badge } from '../ui/badge'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '../ui/hover-card'
import type { UsageOverviewDailyPoint } from './usage-overview-types'
import { getIntlLocale, translate } from '@/i18n/i18n'

const INTENSITY_CLASS: Record<UsageOverviewDailyPoint['intensity'], string> = {
  0: 'border-border/60 bg-muted/40',
  1: 'border-border/60 bg-muted-foreground/20',
  2: 'border-border/60 bg-muted-foreground/35',
  3: 'border-border/60 bg-muted-foreground/55',
  4: 'border-border/60 bg-foreground/75'
}

/** Preserve the calendar day when formatting dates in the viewer's language. */
function formatDayLabel(day: string, full = false): string {
  const parsed = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) {
    return day
  }
  return parsed.toLocaleDateString(getIntlLocale(), {
    month: full ? 'long' : 'short',
    day: 'numeric',
    ...(full ? ({ year: 'numeric', weekday: 'long' } as const) : {}),
    timeZone: 'UTC'
  })
}

/** Show daily token intensity with provider details on hover or keyboard focus. */
export function DailyIntensityGrid({
  days,
  bestDay
}: {
  days: UsageOverviewDailyPoint[]
  bestDay: UsageOverviewDailyPoint | null
}): React.JSX.Element {
  const locale = getIntlLocale()
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumSignificantDigits: 2 })
  const providers = [
    {
      key: 'claudeTokens',
      label: translate('auto.components.stats.usage.overview.model.544d6d4c16', 'Claude')
    },
    {
      key: 'codexTokens',
      label: translate('auto.components.stats.usage.overview.model.eb220d193b', 'Codex')
    },
    {
      key: 'openCodeTokens',
      label: translate('auto.components.stats.usage.overview.model.bc474051e5', 'OpenCode')
    },
    { key: 'museTokens', label: translate('auto.lib.agent.catalog.muse_label', 'Muse') }
  ] as const

  return (
    <section className="rounded-lg border border-border/60 bg-card/40 p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-foreground">
            {translate(
              'auto.components.stats.usage.overview.sections.69e2b50427',
              'Daily intensity'
            )}
          </h4>
          <p className="text-xs text-muted-foreground">
            {translate(
              'auto.components.stats.usage.overview.sections.recentCombinedActivity',
              'Recent combined Claude, Codex, OpenCode, and Muse token activity.'
            )}
          </p>
        </div>
        {bestDay && bestDay.totalTokens > 0 ? (
          <Badge variant="outline" className="shrink-0">
            {translate('auto.components.stats.usage.overview.sections.c424eb3f8e', 'Best:')}
            {formatDayLabel(bestDay.day)}
          </Badge>
        ) : null}
      </div>

      <div
        className="grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1 sm:grid-cols-[repeat(21,minmax(0,1fr))]"
        aria-label={translate(
          'auto.components.stats.usage.overview.sections.52d9221dc0',
          'Recent token activity heatmap'
        )}
      >
        {days.map((day) => {
          const date = formatDayLabel(day.day, true)
          const total = translate(
            'auto.components.stats.usage.overview.sections.tokenTotal',
            '{{tokens}} tokens',
            {
              tokens: day.totalTokens.toLocaleString(locale)
            }
          )
          const contributions = providers
            .filter((provider) => day[provider.key] > 0)
            .map((provider) => ({
              label: provider.label,
              tokens: day[provider.key].toLocaleString(locale),
              share: percent.format(day[provider.key] / day.totalTokens)
            }))
          const description = [
            date,
            total,
            ...contributions.map(
              (provider) => `${provider.label}: ${provider.tokens} (${provider.share})`
            )
          ].join('. ')

          return (
            <HoverCard key={day.day}>
              <HoverCardTrigger asChild>
                <button
                  type="button"
                  className={`aspect-square min-h-3 rounded-[2px] border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${INTENSITY_CLASS[day.intensity]}`}
                  aria-label={description}
                />
              </HoverCardTrigger>
              <HoverCardContent side="top">
                <div className="space-y-2 text-xs">
                  <p className="font-medium">{date}</p>
                  <p className="font-semibold tabular-nums">{total}</p>
                  {contributions.length > 0 ? (
                    <dl className="space-y-1">
                      {contributions.map((provider) => (
                        <div
                          key={provider.label}
                          className="flex items-baseline justify-between gap-4"
                        >
                          <dt>{provider.label}</dt>
                          <dd className="tabular-nums">
                            {provider.tokens}{' '}
                            <span className="text-muted-foreground">({provider.share})</span>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                </div>
              </HoverCardContent>
            </HoverCard>
          )
        })}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>{formatDayLabel(days[0]?.day ?? '')}</span>
        <span>{translate('auto.components.stats.usage.overview.sections.1dd166c920', 'Less')}</span>
        <div className="flex items-center gap-1" aria-hidden>
          {([0, 1, 2, 3, 4] as const).map((intensity) => (
            <span
              key={intensity}
              className={`size-2 rounded-[2px] border ${INTENSITY_CLASS[intensity]}`}
            />
          ))}
        </div>
        <span>{translate('auto.components.stats.usage.overview.sections.f6df0d7d6d', 'More')}</span>
        <span>{formatDayLabel(days.at(-1)?.day ?? '')}</span>
      </div>
    </section>
  )
}
