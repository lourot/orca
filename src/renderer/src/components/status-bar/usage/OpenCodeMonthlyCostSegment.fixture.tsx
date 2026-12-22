import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { OpenCodeMonthlyCost } from '../../../../../shared/agent-usage/analytics/opencode-usage-types'
import type { StatusBarUsageMode } from '../../../../../shared/status-bar/status-bar-usage-mode'
import type { UsagePercentageDisplay } from '../../../../../shared/agent-usage/display/usage-percentage-display'
import { OpenCodeMonthlyCostRow, OpenCodeMonthlyCostSegment } from './OpenCodeMonthlyCostSegment'
import { ProviderSegment } from './StatusBarProviderSegment'

/** Footer and roster states beside an existing provider's monthly meter. */
function monthlyCostFixture({
  usedPercent = 25,
  display = 'used',
  mode = 'verbose',
  width = 360
}: {
  usedPercent?: number | null
  display?: UsagePercentageDisplay
  mode?: StatusBarUsageMode
  width?: number
} = {}) {
  const usage: OpenCodeMonthlyCost = {
    status: 'ok',
    month: '2026-11',
    estimatedCostUsd: usedPercent === null ? null : usedPercent * 3,
    monthlyCapUsd: 300,
    usedPercent,
    updatedAt: 0,
    error: null
  }
  return defineFixture({
    width,
    render: () => (
      <div className="space-y-4 bg-background py-3 text-foreground">
        <div className="space-y-2 px-3 text-xs">
          <ProviderSegment
            p={{
              provider: 'claude',
              session: null,
              weekly: null,
              monthly: {
                usedPercent: usedPercent ?? 25,
                windowMinutes: 43_200,
                resetsAt: null,
                resetDescription: null
              },
              status: 'ok',
              updatedAt: 0,
              error: null
            }}
            compact={width < 360}
            display={display}
            mode={mode}
          />
          <div>
            <OpenCodeMonthlyCostSegment
              usage={usage}
              display={display}
              mode={mode}
              compact={width < 360}
            />
          </div>
          <div>
            <OpenCodeMonthlyCostSegment usage={usage} display={display} mode={mode} compact />
          </div>
        </div>
        <div className="border-y border-border bg-popover text-popover-foreground">
          <OpenCodeMonthlyCostRow usage={usage} display={display} mode={mode} onSelect={() => {}} />
        </div>
      </div>
    )
  })
}

export const used = monthlyCostFixture()
export const remaining = monthlyCostFixture({ display: 'remaining' })
export const compact = monthlyCostFixture({ display: 'remaining', mode: 'compact' })
export const zero = monthlyCostFixture({ usedPercent: 0 })
export const zeroRemaining = monthlyCostFixture({ usedPercent: 0, display: 'remaining' })
export const unknown = monthlyCostFixture({ usedPercent: null })
export const exhausted = monthlyCostFixture({ usedPercent: 100, display: 'remaining' })
export const narrow = monthlyCostFixture({ usedPercent: 85, display: 'remaining', width: 280 })
