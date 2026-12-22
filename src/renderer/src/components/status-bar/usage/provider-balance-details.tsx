import React from 'react'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { UsagePercentageDisplay } from '../../../../../shared/agent-usage/display/usage-percentage-display'
import { PrepaidBalanceDetails } from './PrepaidBalanceDetails'
import { CodexCreditUsageSection } from './codex-credit-usage-section'

/** Codex credits and prepaid balances, listed under a provider's usage windows. */
export function ProviderBalanceDetails({
  p,
  classes,
  usagePercentageDisplay,
  now
}: {
  p: ProviderRateLimits
  classes: { textClass: string; mutedClass: string; faintClass: string }
  usagePercentageDisplay: UsagePercentageDisplay
  now: number
}): React.JSX.Element {
  return (
    <>
      {p.creditUsage ? (
        <CodexCreditUsageSection
          usage={p.creditUsage}
          textClass={classes.textClass}
          mutedClass={classes.mutedClass}
          usagePercentageDisplay={usagePercentageDisplay}
          now={now}
        />
      ) : null}
      {p.prepaidBalance ? <PrepaidBalanceDetails balance={p.prepaidBalance} {...classes} /> : null}
    </>
  )
}
