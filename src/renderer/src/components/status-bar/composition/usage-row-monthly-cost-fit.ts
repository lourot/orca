import {
  chooseUsageRowLayout,
  type UsageChipFacts,
  type UsageRowLayout,
  type UsageRowWidths
} from './status-bar-usage-collapse'

/** Measuring-row key of the OpenCode monthly estimate, read like a chip by `readUsageRowWidths`. */
export const OPEN_CODE_MONTHLY_COST_MEASURE_KEY = 'opencode-monthly-cost'

/**
 * Usage row form that leaves room for the OpenCode monthly estimate. The estimate follows the chips
 * at the same level but never folds into "+N", so each level is tried with its own width reserved.
 */
export function chooseUsageRowLayoutWithMonthlyCost(
  widths: UsageRowWidths,
  chips: readonly UsageChipFacts[]
): UsageRowLayout {
  const monthlyCost = widths.chips[OPEN_CODE_MONTHLY_COST_MEASURE_KEY]
  if (!monthlyCost) {
    return chooseUsageRowLayout(widths, chips)
  }
  const gap = chips.length > 0 ? widths.chipGap : 0
  const reserving = (level: 0 | 1 | 2): UsageRowLayout =>
    chooseUsageRowLayout(
      { ...widths, available: widths.available - monthlyCost[level] - gap },
      chips
    )
  for (const level of [0, 1] as const) {
    const layout = reserving(level)
    if (layout.level <= level && layout.collapsed.length === 0) {
      return { level, collapsed: [] }
    }
  }
  return reserving(2)
}
