import type { OpenCodeMonthlyCost } from '../../../../../shared/agent-usage/analytics/opencode-usage-types'
import type { StatusBarUsageMode } from '../../../../../shared/status-bar/status-bar-usage-mode'
import {
  getDisplayedUsagePercentage,
  type UsagePercentageDisplay
} from '../../../../../shared/agent-usage/display/usage-percentage-display'
import { Progress } from '@/components/ui/progress'
import { OpenCodeGoIcon } from '../accounts/provider-icons'
import { getIntlLocale, translate } from '@/i18n/i18n'
import { formatUsagePercentageLabel } from './usage-percentage-label'
import { USAGE_URGENT_PERCENT, USAGE_WARNING_PERCENT } from './usage-health-tone'
import { USAGE_ROW_LEVELS } from '../composition/status-bar-usage-collapse'
import { OPEN_CODE_MONTHLY_COST_MEASURE_KEY } from '../composition/usage-row-monthly-cost-fit'

function formatUsd(value: number): string {
  return new Intl.NumberFormat(getIntlLocale(), {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2
  }).format(value)
}

function formatPercent(value: number | null, display: UsagePercentageDisplay): string {
  return value === null || !Number.isFinite(value)
    ? '--'
    : formatUsagePercentageLabel(value, display)
}

/** Shows a known monthly estimate without treating missing usage as zero. */
function MonthlyCostProgress({
  usage,
  display,
  label,
  roster = false
}: {
  usage: OpenCodeMonthlyCost
  display: UsagePercentageDisplay
  label: string
  roster?: boolean
}): React.JSX.Element | null {
  const used = usage.usedPercent
  if (
    usage.status !== 'ok' ||
    usage.estimatedCostUsd === null ||
    !Number.isFinite(usage.estimatedCostUsd) ||
    used === null ||
    !Number.isFinite(used)
  ) {
    return null
  }
  return (
    <Progress
      value={getDisplayedUsagePercentage(used, display)}
      aria-label={label}
      aria-valuetext={formatPercent(used, display)}
      variant={
        roster && used >= USAGE_URGENT_PERCENT
          ? 'usage-urgent'
          : roster && used >= USAGE_WARNING_PERCENT
            ? 'usage-warning'
            : 'usage'
      }
      className={roster ? 'h-[5px] w-7 shrink-0' : 'h-1.5 w-12 shrink-0'}
    />
  )
}

/** Monthly estimated spend in the status bar, using the shared usage display preferences. */
export function OpenCodeMonthlyCostSegment({
  usage,
  compact = false,
  iconOnly = false,
  display = 'used',
  mode = 'verbose'
}: {
  usage: OpenCodeMonthlyCost
  compact?: boolean
  iconOnly?: boolean
  display?: UsagePercentageDisplay
  mode?: StatusBarUsageMode
}): React.JSX.Element {
  const cost = usage.estimatedCostUsd === null ? '--' : formatUsd(usage.estimatedCostUsd)
  const cap = formatUsd(usage.monthlyCapUsd)
  const estimateLabel = translate(
    'auto.components.status.bar.StatusBar.openCodeMonthlyCostLabel',
    'Monthly estimate from ccusage'
  )
  const providerName = translate(
    'auto.components.status.bar.StatusBar.openCodeProviderName',
    'OpenCode'
  )
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-muted-foreground"
      title={`${providerName}: ${estimateLabel} · ${cost} / ${cap} · ${formatPercent(usage.usedPercent, display)}`}
    >
      <OpenCodeGoIcon size={13} />
      {mode === 'verbose' && !compact && !iconOnly ? (
        <MonthlyCostProgress
          usage={usage}
          display={display}
          label={`${providerName}: ${estimateLabel}`}
        />
      ) : null}
      {!compact && !iconOnly ? (
        <span className="font-medium text-foreground">{providerName}</span>
      ) : null}
      {!iconOnly ? (
        <span className="tabular-nums">
          ~{cost} / {cap}
        </span>
      ) : null}
    </span>
  )
}

/** The estimate at every usage row level, for the hidden row the usage chips are fitted from. */
export function OpenCodeMonthlyCostMeasure({
  usage,
  display,
  levelMode
}: {
  usage: OpenCodeMonthlyCost
  display: UsagePercentageDisplay
  levelMode: (level: number) => StatusBarUsageMode
}): React.JSX.Element {
  return (
    <>
      {USAGE_ROW_LEVELS.map((level, index) => (
        <span
          key={index}
          data-measure-chip={OPEN_CODE_MONTHLY_COST_MEASURE_KEY}
          data-measure-level={index}
          className="inline-flex"
        >
          <OpenCodeMonthlyCostSegment
            usage={usage}
            compact={level.compact}
            display={display}
            mode={levelMode(index)}
          />
        </span>
      ))}
    </>
  )
}

/** Clickable monthly estimate with a progress bar in the detailed usage roster. */
export function OpenCodeMonthlyCostRow({
  usage,
  onSelect,
  display = 'used',
  mode = 'verbose'
}: {
  usage: OpenCodeMonthlyCost
  onSelect: () => void
  display?: UsagePercentageDisplay
  mode?: StatusBarUsageMode
}): React.JSX.Element {
  const cost = usage.estimatedCostUsd === null ? '--' : formatUsd(usage.estimatedCostUsd)
  const cap = formatUsd(usage.monthlyCapUsd)
  const estimateLabel = translate(
    'auto.components.status.bar.StatusBar.openCodeMonthlyCostLabel',
    'Monthly estimate from ccusage'
  )
  const providerName = translate(
    'auto.components.status.bar.StatusBar.openCodeProviderName',
    'OpenCode'
  )
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex w-full cursor-pointer items-center gap-2.5 rounded-none px-3.5 py-2.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      title={`${providerName}: ${estimateLabel}`}
    >
      <span className="flex size-5 shrink-0 items-center justify-center rounded-md border border-border bg-secondary">
        <OpenCodeGoIcon size={13} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2 text-[13px]">
          <span className="font-medium text-foreground">{providerName}</span>
          <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">
            ~{cost} / {cap}
          </span>
        </span>
        <span className="flex items-center gap-1.5 text-2xs text-muted-foreground">
          <span className="min-w-0 flex-1 truncate">{estimateLabel}</span>
          {mode === 'verbose' ? (
            <MonthlyCostProgress
              usage={usage}
              display={display}
              label={`${providerName}: ${estimateLabel}`}
              roster
            />
          ) : null}
          <span className="shrink-0 tabular-nums">{formatPercent(usage.usedPercent, display)}</span>
        </span>
      </span>
    </button>
  )
}
