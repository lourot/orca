import { describe, expect, it } from 'vitest'
import { isDarkWakeSystemState, isOnBatteryPowerSource } from './macos-dark-wake'

describe('isDarkWakeSystemState', () => {
  it('reads a dark wake only from a capabilities line without Graphics', () => {
    expect(
      isDarkWakeSystemState(
        'Current System Capabilities are: CPU Graphics Audio Network \nCurrent Power State: 4\n'
      )
    ).toBe(false)
    expect(
      isDarkWakeSystemState(
        'Current System Capabilities are: CPU Network \nCurrent Power State: 4\n'
      )
    ).toBe(true)
    // Unparseable output never holds the schedule back.
    expect(isDarkWakeSystemState('')).toBe(false)
    expect(isDarkWakeSystemState('pmset: unknown option systemstate\n')).toBe(false)
  })

  it('reads battery power only from the drawing-from line', () => {
    expect(
      isOnBatteryPowerSource(
        "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t54%; discharging; present: true\n"
      )
    ).toBe(true)
    expect(
      isOnBatteryPowerSource(
        "Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t94%; charging; present: true\n"
      )
    ).toBe(false)
    expect(isOnBatteryPowerSource('')).toBe(false)
  })
})
