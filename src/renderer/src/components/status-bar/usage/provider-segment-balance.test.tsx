import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  CodexCreditUsage,
  ProviderRateLimits
} from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { ProviderSegment } from './StatusBarProviderSegment'

const compactMessages = vi.hoisted(() => ({ balance: '' }))

afterEach(() => {
  compactMessages.balance = ''
})

vi.mock('@/i18n/i18n', () => ({
  i18n: { language: 'en' },
  getIntlLocale: () => 'en-US',
  translate: (_key: string, fallback: string, values?: Record<string, string>) => {
    let result =
      _key === 'auto.components.status.bar.StatusBar.4fba7dc1e7' && compactMessages.balance
        ? compactMessages.balance
        : fallback
    for (const [key, value] of Object.entries(values ?? {})) {
      result = result.replace(`{{${key}}}`, value)
    }
    return result
  }
}))

vi.mock('@/components/agent/icons/AgentIcon', () => ({
  AgentIcon: () => null
}))

vi.mock('../../../store', () => ({
  useAppStore: (selector: (state: { usagePercentageDisplay: 'used' | 'remaining' }) => unknown) =>
    selector({ usagePercentageDisplay: 'used' })
}))

function openCodeGo(sessionUsedPercent: number, balance = 12.4): ProviderRateLimits {
  return {
    provider: 'opencode-go',
    session: {
      usedPercent: sessionUsedPercent,
      windowMinutes: 300,
      resetsAt: null,
      resetDescription: null
    },
    weekly: { usedPercent: 40, windowMinutes: 10080, resetsAt: null, resetDescription: null },
    extraUsage: {
      balance,
      unit: 'currency',
      currencyCode: 'USD',
      enabled: true,
      disabledReason: null,
      spent: null,
      spendLimit: null,
      spentPercent: null,
      resetsAt: null
    },
    updatedAt: Date.now(),
    error: null,
    status: 'ok'
  }
}

function claudeUnknownBalance(): ProviderRateLimits {
  return {
    provider: 'claude',
    session: { usedPercent: 100, windowMinutes: 300, resetsAt: null, resetDescription: null },
    weekly: { usedPercent: 40, windowMinutes: 10080, resetsAt: null, resetDescription: null },
    extraUsage: {
      balance: null,
      unit: 'currency',
      currencyCode: 'EUR',
      enabled: true,
      disabledReason: null,
      spent: 50,
      spendLimit: 2000,
      spentPercent: 2.5,
      resetsAt: null
    },
    updatedAt: Date.now(),
    error: null,
    status: 'ok'
  }
}

function codexCredits(sessionUsedPercent: number): ProviderRateLimits {
  return {
    provider: 'codex',
    session: {
      usedPercent: sessionUsedPercent,
      windowMinutes: 300,
      resetsAt: null,
      resetDescription: null
    },
    weekly: { usedPercent: 40, windowMinutes: 10080, resetsAt: null, resetDescription: null },
    extraUsage: {
      balance: 500,
      unit: 'credits',
      unlimited: false,
      enabled: true,
      disabledReason: null,
      resetsAt: null
    },
    updatedAt: Date.now(),
    error: null,
    status: 'ok'
  }
}

function claudeDisabledCredits(): ProviderRateLimits {
  return {
    provider: 'claude',
    session: { usedPercent: 100, windowMinutes: 300, resetsAt: null, resetDescription: null },
    weekly: { usedPercent: 80, windowMinutes: 10080, resetsAt: null, resetDescription: null },
    extraUsage: {
      balance: 0,
      unit: 'currency',
      currencyCode: 'EUR',
      enabled: false,
      disabledReason: 'out_of_credits',
      spent: 0,
      spendLimit: 2000,
      spentPercent: 0,
      resetsAt: null
    },
    updatedAt: Date.now(),
    error: null,
    status: 'ok'
  }
}

describe('ProviderSegment extra-usage balance token', () => {
  it.each([
    ['Spanish', 'saldo {{value0}}', 'saldo $12.40'],
    ['French', 'solde {{value0}}', 'solde $12.40']
  ])('lets %s put the balance label before its amount', (_locale, message, expected) => {
    compactMessages.balance = message
    const markup = renderToStaticMarkup(
      <ProviderSegment p={openCodeGo(100)} compact={false} display="used" />
    )
    expect(markup).toContain(expected)
    expect(markup).not.toContain('{{value0}}')
  })

  it('reveals the remaining balance once a plan window is capped', () => {
    const markup = renderToStaticMarkup(
      <ProviderSegment p={openCodeGo(100)} compact={false} display="used" />
    )

    expect(markup).toContain('$12.40')
    expect(markup).toContain('bal')
  })

  it.each([0, -1.25])(
    'hides a depleted currency balance of %s from the compact segment',
    (balance) => {
      const markup = renderToStaticMarkup(
        <ProviderSegment p={openCodeGo(100, balance)} compact={false} display="used" />
      )

      expect(markup).not.toContain('bal')
      expect(markup).not.toContain('$0.00')
      expect(markup).not.toContain('-$1.25')
    }
  )

  it('hides the balance while plan windows still have headroom', () => {
    const markup = renderToStaticMarkup(
      <ProviderSegment p={openCodeGo(20)} compact={false} display="used" />
    )

    expect(markup).not.toContain('$12.40')
    expect(markup).not.toContain('bal')
  })

  it('does not reveal an unavailable balance as zero when a window is capped', () => {
    const markup = renderToStaticMarkup(
      <ProviderSegment p={claudeUnknownBalance()} compact={false} display="used" />
    )

    expect(markup).not.toContain('€0.00')
    expect(markup).not.toContain('bal')
  })

  it('does not reveal a disabled balance even when a window is capped', () => {
    const markup = renderToStaticMarkup(
      <ProviderSegment p={claudeDisabledCredits()} compact={false} display="used" />
    )

    expect(markup).not.toContain('bal')
  })

  it('reveals a Codex credit count (not a currency amount) when a window caps', () => {
    const markup = renderToStaticMarkup(
      <ProviderSegment p={codexCredits(100)} compact={false} display="used" />
    )

    expect(markup).toContain('500 credits')
    expect(markup).not.toContain('$500')
    expect(markup).not.toContain('bal')
  })
})

describe('ProviderSegment Codex credit label', () => {
  it.each([
    ['a zero balance', { remainingCredits: 0 }, 'Active account 0.0 credits remaining'],
    ['a positive balance', { remainingCredits: 25.5 }, 'Active account 25.5 credits remaining'],
    [
      'a monthly usage percentage',
      { usedCredits: 25, limitCredits: 100, remainingCredits: 75, usedPercent: 25 },
      'Active account 75% left mo'
    ],
    [
      'used credits and a limit without a percentage',
      { usedCredits: 25, limitCredits: 100, remainingCredits: 75 },
      'Active account 25.0 / 100.0 credits used'
    ],
    ['provider usage alone', { usedCredits: 25 }, 'Active account 25.0 credits used'],
    [
      'a local estimate',
      { source: 'local-estimate', scope: 'local-accounts', usedCredits: 25 },
      'Local accounts · estimated ~25.0 credits'
    ],
    [
      'unlimited credits',
      { unlimited: true, remainingCredits: 0 },
      'Active account Unlimited credits'
    ],
    ['unavailable amounts', {}, 'Active account Credits unavailable']
  ] satisfies [string, Partial<CodexCreditUsage>, string][])(
    'shows %s alongside the weekly window',
    (_scenario, creditUsage, expected) => {
      const provider: ProviderRateLimits = {
        ...codexCredits(25),
        session: null,
        extraUsage: null,
        creditUsage: {
          usedCredits: null,
          limitCredits: null,
          remainingCredits: null,
          usedPercent: null,
          resetsAt: null,
          unlimited: false,
          source: 'provider',
          scope: 'active-account',
          ...creditUsage
        }
      }

      const markup = renderToStaticMarkup(
        <ProviderSegment p={provider} compact={false} display="remaining" />
      )

      expect(markup).toContain(expected)
      expect(markup).toContain('60% wk')
    }
  )
})
