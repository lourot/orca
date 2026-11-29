import { defineFixture } from '../../component-fixtures/component-fixture'
import { DailyIntensityGrid } from './DailyIntensityGrid'
import { getRecentUsageDays } from './usage-overview-daily-series'
import type { UsageOverviewDailyPoint } from './usage-overview-types'

const bestDay: UsageOverviewDailyPoint = {
  day: '2026-11-14',
  totalTokens: 12_345_678,
  claudeTokens: 12_000_000,
  codexTokens: 300_000,
  openCodeTokens: 40_000,
  museTokens: 5_678,
  intensity: 4
}
const days = getRecentUsageDays(
  [
    bestDay,
    {
      day: '2026-11-23',
      totalTokens: 100_000,
      claudeTokens: 10_000,
      codexTokens: 60_000,
      openCodeTokens: 20_000,
      museTokens: 10_000,
      intensity: 1
    },
    {
      day: '2026-11-29',
      totalTokens: 80_000,
      claudeTokens: 0,
      codexTokens: 80_000,
      openCodeTokens: 0,
      museTokens: 0,
      intensity: 1
    }
  ],
  42,
  new Date(2026, 10, 29)
)

export const wide = defineFixture({
  width: 800,
  render: () => <DailyIntensityGrid days={days} bestDay={bestDay} />
})

export const narrow = defineFixture({
  width: 420,
  render: () => <DailyIntensityGrid days={days} bestDay={bestDay} />
})

export const empty = defineFixture({
  width: 420,
  render: () => (
    <DailyIntensityGrid days={getRecentUsageDays([], 42, new Date(2026, 10, 29))} bestDay={null} />
  )
})
