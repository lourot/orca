// @vitest-environment happy-dom

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'

const mocks = vi.hoisted(() => ({
  now: 1_000_000_000,
  useResetCountdownClock: vi.fn(() => 1_000_000_000)
}))

vi.mock('@/i18n/i18n', () => ({
  getIntlLocale: () => 'en-US',
  translate: (_key: string, fallback: string, values?: Record<string, string>) =>
    Object.entries(values ?? {}).reduce(
      (result, [key, value]) => result.replace(`{{${key}}}`, value),
      fallback
    )
}))
vi.mock('@/components/agent/icons/AgentIcon', () => ({
  AgentIcon: ({ agent }: { agent: string }) => <span data-agent-icon={agent} />
}))
vi.mock('@/hooks/useResetCountdownClock', () => ({
  useResetCountdownClock: mocks.useResetCountdownClock
}))
vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenuItem: ({
    children,
    onSelect: _onSelect,
    ...props
  }: React.PropsWithChildren<{ onSelect?: () => void }>) => <div {...props}>{children}</div>
}))

import { UsageRow } from './UsageRosterPanel'

const signedOutCodex: ProviderRateLimits = {
  provider: 'codex',
  session: null,
  weekly: null,
  updatedAt: 0,
  error: 'ChatGPT authentication required to read rate limits',
  status: 'error'
}

describe('UsageRow monthly credits', () => {
  it('renders absolute active-account monthly credits in the verbose row', () => {
    const markup = renderToStaticMarkup(
      <UsageRow
        p={{
          ...signedOutCodex,
          creditUsage: {
            usedCredits: 123.4,
            limitCredits: 10_000,
            remainingCredits: 9_876.6,
            usedPercent: 1.234,
            resetsAt: null,
            unlimited: false,
            source: 'provider',
            scope: 'active-account'
          },
          status: 'ok',
          error: null
        }}
        display="used"
        state={{ kind: 'usage', statusLabel: null }}
        showSignInAction={false}
        now={mocks.now}
      />
    )

    expect(markup).toContain('Active account')
    expect(markup).toContain('123.4 / 10,000 credits')
  })

  it('labels local estimated credits explicitly', () => {
    const markup = renderToStaticMarkup(
      <UsageRow
        p={{
          ...signedOutCodex,
          creditUsage: {
            usedCredits: 123.4,
            limitCredits: null,
            remainingCredits: null,
            usedPercent: null,
            resetsAt: null,
            unlimited: false,
            source: 'local-estimate',
            scope: 'local-accounts'
          },
          status: 'ok',
          error: null
        }}
        display="used"
        state={{ kind: 'usage', statusLabel: null }}
        showSignInAction={false}
        now={mocks.now}
      />
    )

    expect(markup).toContain('Local accounts · estimated')
    expect(markup).toContain('~123.4 credits')
  })
})
