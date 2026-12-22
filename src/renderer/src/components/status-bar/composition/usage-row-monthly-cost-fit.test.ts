import { describe, expect, it } from 'vitest'
import {
  OPEN_CODE_MONTHLY_COST_MEASURE_KEY,
  chooseUsageRowLayoutWithMonthlyCost
} from './usage-row-monthly-cost-fit'

const CHIPS = [
  { provider: 'claude', urgent: false, percentage: [false, false, false] as const },
  { provider: 'codex', urgent: false, percentage: [false, false, false] as const }
]

function widths(available: number, monthlyCost?: [number, number, number]) {
  return {
    available,
    chipGap: 10,
    unitLabelWidth: 0,
    moreChipWidth: 20,
    chips: {
      claude: [100, 60, 30] as const,
      codex: [100, 60, 30] as const,
      ...(monthlyCost ? { [OPEN_CODE_MONTHLY_COST_MEASURE_KEY]: monthlyCost } : {})
    }
  }
}

describe('chooseUsageRowLayoutWithMonthlyCost', () => {
  it('keeps the roomiest form when the chips and the full estimate fit', () => {
    expect(chooseUsageRowLayoutWithMonthlyCost(widths(400, [120, 80, 40]), CHIPS)).toEqual({
      level: 0,
      collapsed: []
    })
  })

  it('compacts the chips when only the estimate would overflow the roomiest form', () => {
    expect(chooseUsageRowLayoutWithMonthlyCost(widths(300, [120, 80, 40]), CHIPS)).toEqual({
      level: 1,
      collapsed: []
    })
  })

  it('folds chips into "+N" before dropping the estimate in a narrow bar', () => {
    expect(chooseUsageRowLayoutWithMonthlyCost(widths(120, [120, 80, 40]), CHIPS)).toEqual({
      level: 2,
      collapsed: ['codex']
    })
  })

  it('lays out the chips alone when there is no estimate', () => {
    expect(chooseUsageRowLayoutWithMonthlyCost(widths(300), CHIPS)).toEqual({
      level: 0,
      collapsed: []
    })
  })
})
