import { useMemo, useState } from 'react'
import type { DailyAgentActivitySnapshot } from '../../../../shared/diagnostics/process-stats-types'
import { getIntlLocale, translate } from '@/i18n/i18n'
import { cn } from '@/lib/class-names'
import { Button } from '../ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { dailyActivityDays, type DailyActivityDay } from './daily-agent-activity-days'

const HOUR_MS = 3_600_000

/** Format a host calendar label in the viewer's language. */
function activityDate(day: string, full = false): string {
  return new Intl.DateTimeFormat(getIntlLocale(), {
    month: full ? 'long' : 'short',
    day: 'numeric',
    ...(full ? ({ year: 'numeric', weekday: 'long' } as const) : {}),
    timeZone: 'UTC'
  }).format(new Date(`${day}T00:00:00Z`))
}

/** Keep the scale readable when a work interval is shorter than an hour. */
function workScale(ms: number): string {
  const unit = ms === 0 || ms >= HOUR_MS ? 'hour' : ms >= 60_000 ? 'minute' : 'second'
  const divisor = unit === 'hour' ? HOUR_MS : unit === 'minute' ? 60_000 : 1_000
  return new Intl.NumberFormat(getIntlLocale(), {
    style: 'unit',
    unit,
    maximumFractionDigits: unit === 'second' ? 3 : 2
  }).format(ms / divisor)
}

/** Display the total as hours, minutes and seconds without rolling hours into days. */
function workDuration(ms: number): string {
  const locale = getIntlLocale()
  return [
    Math.floor(ms / HOUR_MS).toLocaleString(locale),
    (Math.floor(ms / 60_000) % 60).toLocaleString(locale, { minimumIntegerDigits: 2 }),
    ((ms % 60_000) / 1_000).toLocaleString(locale, {
      minimumIntegerDigits: 2,
      maximumFractionDigits: 3
    })
  ].join(':')
}

/** Render one metric on the shared calendar grid. */
function DailyHistogram({
  days,
  columns,
  metric,
  label
}: {
  days: DailyActivityDay[]
  columns: string
  metric: 'agentsStarted' | 'workMs'
  label: string
}): React.JSX.Element {
  const isWork = metric === 'workMs'
  const ceiling = days.reduce((max, day) => Math.max(max, day[metric] ?? 0), 0)
  const scale = isWork ? workScale(ceiling) : ceiling.toLocaleString(getIntlLocale())
  const measuredBar = isWork ? 'bg-chart-3' : 'bg-chart-2'
  const estimatedBar = isWork ? 'border-chart-3 bg-chart-3/25' : 'border-chart-2 bg-chart-2/25'
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-foreground">{label}</span>
        <span className="tabular-nums text-muted-foreground">{`0–${scale}`}</span>
      </div>
      <div
        className="grid h-20 items-end gap-px border-b border-border"
        style={{ gridTemplateColumns: columns }}
      >
        {days.map((day) => {
          const value = day[metric]
          return (
            <Tooltip key={day.day}>
              <TooltipTrigger asChild>
                <span className="relative flex h-full items-end justify-center">
                  {new Date(`${day.day}T00:00:00Z`).getUTCDay() === 1 ? (
                    <span className="pointer-events-none absolute inset-y-0 left-0 border-l border-dashed border-border" />
                  ) : null}
                  {value !== null ? (
                    <span
                      className={cn(
                        'relative w-full max-w-10 rounded-t-sm',
                        day.coverage === 'estimated'
                          ? ['border border-dashed', estimatedBar]
                          : measuredBar
                      )}
                      style={{ height: value === 0 ? 1 : `${(value / ceiling) * 100}%` }}
                    />
                  ) : null}
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={4}>
                {activityDate(day.day, true)}
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>
    </div>
  )
}

/** Provide the values and their provenance to keyboard and screen reader users. */
function DailyValuesTable({
  days,
  agents,
  time
}: {
  days: DailyActivityDay[]
  agents: string
  time: string
}): React.JSX.Element {
  const coverage = {
    measured: translate('auto.stats.dailyActivity.measured', 'Measured'),
    estimated: translate('auto.stats.dailyActivity.estimated', 'Estimated'),
    partial: translate('auto.stats.dailyActivity.partial', 'Partial day'),
    missing: translate('auto.stats.dailyActivity.missing', 'Unavailable')
  }
  return (
    <div className="scrollbar-sleek max-h-64 overflow-auto">
      <table className="w-full text-left text-xs tabular-nums">
        <thead>
          <tr className="border-b border-border text-muted-foreground">
            <th scope="col" className="p-2">
              {translate('auto.stats.dailyActivity.date', 'Date')}
            </th>
            <th scope="col" className="p-2">
              {agents}
            </th>
            <th scope="col" className="p-2">
              {translate('auto.stats.dailyActivity.duration', '{{metric}} (h:mm:ss)', {
                metric: time
              })}
            </th>
            <th scope="col" className="p-2">
              {translate('auto.stats.dailyActivity.coverage', 'Coverage')}
            </th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.day} className="border-b border-border/60">
              <th scope="row" className="p-2 font-medium">
                {activityDate(day.day, true)}
              </th>
              <td className="p-2">{day.agentsStarted?.toLocaleString(getIntlLocale()) ?? '—'}</td>
              <td className="p-2">{day.workMs === null ? '—' : workDuration(day.workMs)}</td>
              <td className="p-2">{coverage[day.coverage]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Show measured daily activity and any imported estimates together on one calendar. */
export function DailyAgentActivityCharts({
  snapshot
}: {
  snapshot: DailyAgentActivitySnapshot
}): React.JSX.Element {
  const [range, setRange] = useState<'90d' | 'all'>('90d')
  const [showValues, setShowValues] = useState(false)
  const days = useMemo(() => dailyActivityDays(snapshot, range), [snapshot, range])
  const columns = `repeat(${days.length}, minmax(0, 1fr))`
  const agents = translate('auto.components.stats.StatsPane.9dbec9e675', 'Agents spawned')
  const time = translate('auto.components.stats.StatsPane.1c96f433e2', 'Time agents worked')
  const tickStep = Math.ceil(days.length / 4)

  return (
    <>
      <div className="flex flex-wrap items-center gap-1">
        {(
          [
            ['90d', translate('auto.stats.dailyActivity.90days', 'Last 90 days')],
            ['all', translate('auto.stats.dailyActivity.all', 'All history')]
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            type="button"
            variant={range === value ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={range === value}
            onClick={() => setRange(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      {days.length > 0 ? (
        <div
          className="scrollbar-sleek overflow-x-auto focus-visible:ring-2 focus-visible:ring-ring"
          role="region"
          aria-label={translate('auto.stats.dailyActivity.chartLabel', 'Daily activity charts')}
          tabIndex={0}
        >
          <div aria-hidden="true" className="space-y-3" style={{ minWidth: days.length * 5 }}>
            <DailyHistogram days={days} columns={columns} metric="agentsStarted" label={agents} />
            <DailyHistogram days={days} columns={columns} metric="workMs" label={time} />
            <div
              className="grid h-4 gap-px text-2xs text-muted-foreground"
              style={{ gridTemplateColumns: columns }}
            >
              {days.map(({ day }, index) => {
                const first = index === 0
                const last = index === days.length - 1
                if (
                  !first &&
                  !last &&
                  (index % tickStep !== 0 || days.length - 1 - index <= tickStep / 2)
                ) {
                  return null
                }
                return (
                  <span key={day} className="relative" style={{ gridColumnStart: index + 1 }}>
                    <span
                      className={cn(
                        'absolute whitespace-nowrap',
                        first && last
                          ? 'left-1/2 -translate-x-1/2'
                          : first
                            ? 'left-0'
                            : last
                              ? 'right-0'
                              : 'left-1/2 -translate-x-1/2'
                      )}
                    >
                      {activityDate(day)}
                    </span>
                  </span>
                )
              })}
            </div>
          </div>
        </div>
      ) : null}
      <details onToggle={(event) => setShowValues(event.currentTarget.open)}>
        <summary className="w-fit cursor-pointer rounded-sm text-xs font-medium text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          {translate('auto.stats.dailyActivity.values', 'Daily values')}
        </summary>
        {showValues ? <DailyValuesTable days={days} agents={agents} time={time} /> : null}
      </details>
    </>
  )
}
