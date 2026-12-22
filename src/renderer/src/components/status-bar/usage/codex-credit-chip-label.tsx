import React from 'react'
import type { CodexCreditUsage } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { UsagePercentageDisplay } from '../../../../../shared/agent-usage/display/usage-percentage-display'
import { formatUsagePercentageLabel } from './usage-percentage-label'
import {
  formatCodexCreditAmountLabel,
  formatCodexCreditScope,
  formatCodexCreditShortLabel
} from './codex-credit-usage'

/** Codex credits in a status bar chip, scoped so a local estimate never reads as the account's. */
export function CodexCreditLabel({
  usage,
  display
}: {
  usage: CodexCreditUsage
  display: UsagePercentageDisplay
}): React.JSX.Element {
  const label =
    usage.unlimited || usage.usedPercent === null
      ? formatCodexCreditAmountLabel(usage)
      : `${formatUsagePercentageLabel(usage.usedPercent, display)} ${formatCodexCreditShortLabel(usage)}`
  return <span className="tabular-nums">{`${formatCodexCreditScope(usage.scope)} ${label}`}</span>
}
