// @vitest-environment happy-dom

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { OpenCodeMonthlyCost } from '../../../../../shared/agent-usage/analytics/opencode-usage-types'

vi.mock('@/i18n/i18n', () => ({
  getIntlLocale: () => 'en-US',
  translate: (_key: string, fallback: string, values: Record<string, string> = {}) =>
    Object.entries(values).reduce(
      (text, [key, value]) => text.replace(`{{${key}}}`, value),
      fallback
    )
}))

import { OpenCodeMonthlyCostRow, OpenCodeMonthlyCostSegment } from './OpenCodeMonthlyCostSegment'

const usage: OpenCodeMonthlyCost = {
  status: 'ok',
  month: '2026-09',
  estimatedCostUsd: 20.83,
  monthlyCapUsd: 300,
  usedPercent: (20.83 / 300) * 100,
  updatedAt: 1_767_225_600_000,
  error: null
}

describe('OpenCodeMonthlyCostSegment', () => {
  it('renders the monthly OpenCode estimate and configured cap', () => {
    const markup = renderToStaticMarkup(<OpenCodeMonthlyCostSegment usage={usage} />)

    expect(markup).toContain('OpenCode')
    expect(markup).toContain('~$20.83 / $300.00')
    expect(markup).toContain('Monthly estimate from ccusage')
  })

  it('renders a clickable details row with the current percentage', () => {
    const markup = renderToStaticMarkup(
      <OpenCodeMonthlyCostRow usage={usage} onSelect={() => {}} />
    )

    expect(markup).toContain('OpenCode')
    expect(markup).toContain('7% used')
  })

  it.each<{
    name: string
    override: Partial<OpenCodeMonthlyCost>
    used: number | null
    remaining: number | null
  }>([
    { name: 'partial', override: { usedPercent: 25 }, used: 25, remaining: 75 },
    { name: 'rounded', override: { usedPercent: 20.5 }, used: 21, remaining: 79 },
    { name: 'zero', override: { usedPercent: 0, estimatedCostUsd: 0 }, used: 0, remaining: 100 },
    { name: 'full', override: { usedPercent: 100 }, used: 100, remaining: 0 },
    { name: 'over budget', override: { usedPercent: 150 }, used: 100, remaining: 0 },
    { name: 'negative', override: { usedPercent: -5 }, used: 0, remaining: 100 },
    { name: 'missing percentage', override: { usedPercent: null }, used: null, remaining: null },
    {
      name: 'invalid percentage',
      override: { usedPercent: Number.NaN },
      used: null,
      remaining: null
    },
    {
      name: 'infinite percentage',
      override: { usedPercent: Infinity },
      used: null,
      remaining: null
    },
    { name: 'missing cost', override: { estimatedCostUsd: null }, used: null, remaining: null },
    {
      name: 'invalid cost',
      override: { estimatedCostUsd: Number.NaN },
      used: null,
      remaining: null
    },
    { name: 'unavailable', override: { status: 'unavailable' }, used: null, remaining: null }
  ])(
    'renders $name progress honestly in both surfaces and display directions',
    ({ override, used, remaining }) => {
      const current = { ...usage, ...override }
      for (const display of ['used', 'remaining'] as const) {
        const expected = display === 'used' ? used : remaining
        for (const element of [
          <OpenCodeMonthlyCostSegment
            key="footer"
            usage={current}
            display={display}
            mode="verbose"
          />,
          <OpenCodeMonthlyCostRow
            key="roster"
            usage={current}
            display={display}
            mode="verbose"
            onSelect={() => {}}
          />
        ]) {
          const container = document.createElement('div')
          container.innerHTML = renderToStaticMarkup(element)
          const progress = container.querySelector('[role="progressbar"]')
          if (expected === null) {
            expect(progress).toBeNull()
          } else {
            expect(progress?.getAttribute('aria-valuenow')).toBe(String(expected))
            expect(progress?.getAttribute('aria-label')).toContain('Monthly estimate from ccusage')
            expect(progress?.getAttribute('aria-valuetext')).toBe(
              `${expected}% ${display === 'used' ? 'used' : 'left'}`
            )
            expect(
              progress?.querySelector('[data-slot="progress-indicator"]')?.getAttribute('style')
            ).toContain(`translateX(-${100 - expected}%)`)
          }
        }
      }
    }
  )

  it('keeps compact and icon-only surfaces free of progress bars', () => {
    for (const element of [
      <OpenCodeMonthlyCostSegment key="compact-mode" usage={usage} mode="compact" />,
      <OpenCodeMonthlyCostSegment key="compact-density" usage={usage} compact />,
      <OpenCodeMonthlyCostSegment key="icon-only" usage={usage} iconOnly />,
      <OpenCodeMonthlyCostRow key="roster" usage={usage} mode="compact" onSelect={() => {}} />
    ]) {
      expect(renderToStaticMarkup(element)).not.toContain('role="progressbar"')
    }
    expect(
      renderToStaticMarkup(<OpenCodeMonthlyCostSegment usage={usage} iconOnly />)
    ).not.toContain('~$20.83')
  })

  it('keeps consumption urgency when the remaining bar becomes small', () => {
    const markup = renderToStaticMarkup(
      <OpenCodeMonthlyCostRow
        usage={{ ...usage, usedPercent: 90 }}
        display="remaining"
        onSelect={() => {}}
      />
    )
    expect(markup).toContain('data-variant="usage-urgent"')
    expect(markup).toContain('aria-valuenow="10"')
  })
})
