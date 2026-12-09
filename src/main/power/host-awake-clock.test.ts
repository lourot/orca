import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHostAwakeClock } from './host-awake-clock'

const HOUR_MS = 60 * 60 * 1000

describe('createHostAwakeClock', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('advances while the host runs and stands still across a sleep, before and after the next heartbeat', async () => {
    const clock = createHostAwakeClock()
    const start = clock.now()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(clock.now() - start).toBe(60_000)

    // Suspended: the wall clock jumps an hour and no timer fires meanwhile.
    vi.setSystemTime(Date.now() + HOUR_MS)
    expect(clock.now() - start).toBeLessThan(75_000)

    await vi.advanceTimersByTimeAsync(60_000)
    const awake = clock.now() - start
    expect(awake).toBeGreaterThanOrEqual(120_000)
    expect(awake).toBeLessThan(135_000)
    clock.stop()
  })
})
