import type {
  CodexCreditUsage,
  ProviderRateLimits
} from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { CodexLocalCreditEstimate } from '../../../../../shared/agent-usage/analytics/codex-usage-types'
import { getIntlLocale, translate } from '@/i18n/i18n'

export function applyCodexLocalCreditEstimate(
  provider: ProviderRateLimits | null,
  estimate: CodexLocalCreditEstimate | null,
  allowFallback: boolean
): ProviderRateLimits | null {
  if (!provider || provider.provider !== 'codex' || provider.creditUsage || !allowFallback) {
    return provider
  }
  if (estimate === null) {
    return provider
  }
  return {
    ...provider,
    creditUsage: {
      usedCredits: estimate.usedCredits,
      limitCredits: null,
      remainingCredits: null,
      usedPercent: null,
      resetsAt: estimate.resetsAt,
      unlimited: false,
      source: 'local-estimate',
      scope: estimate.scope
    }
  }
}

export function formatCodexCreditAmount(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) {
    return null
  }
  return value >= 1000 ? Math.round(value).toLocaleString(getIntlLocale()) : value.toFixed(1)
}

/** Codex can report an absolute balance without reporting a monthly percentage. */
export function formatCodexCreditAmountLabel(usage: CodexCreditUsage): string {
  if (usage.unlimited) {
    return translate('auto.components.status.bar.codexCreditUnlimited', 'Unlimited credits')
  }

  const used = formatCodexCreditAmount(usage.usedCredits)
  const limit = formatCodexCreditAmount(usage.limitCredits)
  if (used !== null && limit !== null) {
    return translate(
      'auto.components.status.bar.codexCreditUsedOfLimitWithVerb',
      '{{value0}} / {{value1}} credits used',
      { value0: used, value1: limit }
    )
  }

  const remaining = formatCodexCreditAmount(usage.remainingCredits)
  if (remaining !== null) {
    return translate(
      'auto.components.status.bar.codexCreditRemaining',
      '{{value0}} credits remaining',
      {
        value0: remaining
      }
    )
  }
  if (used === null) {
    return translate('auto.components.status.bar.codexCreditUnavailable', 'Credits unavailable')
  }
  return usage.source === 'local-estimate'
    ? translate('auto.components.status.bar.codexCreditEstimated', '~{{value0}} credits', {
        value0: used
      })
    : translate('auto.components.status.bar.codexCreditUsed', '{{value0}} credits used', {
        value0: used
      })
}

export function formatCodexCreditScope(scope: 'active-account' | 'local-accounts'): string {
  return scope === 'active-account'
    ? translate('auto.components.status.bar.codexCreditScopeActiveFull', 'Active account')
    : translate(
        'auto.components.status.bar.codexCreditScopeLocalEstimateFull',
        'Local accounts · estimated'
      )
}

export function formatCodexCreditShortLabel(usage: {
  source: 'provider' | 'local-estimate'
  usedCredits: number | null
  limitCredits: number | null
}): string {
  if (usage.source === 'local-estimate') {
    return translate('auto.components.status.bar.codexCreditEstimatedShortLabel', 'est.')
  }
  if (usage.usedCredits !== null || usage.limitCredits !== null) {
    return translate('auto.components.status.bar.codexCreditMonthlyShortLabel', 'mo')
  }
  return translate('auto.components.status.bar.codexCreditBalanceShortLabel', 'bal.')
}
