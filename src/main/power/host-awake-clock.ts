/** Milliseconds this host has been awake, on an arbitrary origin; time asleep never advances it. */
export type AwakeClock = () => number

const HEARTBEAT_MS = 5_000
/** Gaps up to this much past a heartbeat are timer jitter or a busy event loop, not sleep. */
const SLEEP_SLACK_MS = 5_000

/**
 * Wall time minus the gaps between heartbeats, which only a suspended host leaves.
 *
 * Node's monotonic clocks cannot do this: libuv reads `mach_continuous_time` on macOS, which
 * keeps counting while the Mac sleeps. Electron's `resume` cannot either: it fires on every
 * macOS DarkWake too, and no `powerMonitor` exists in the headless daemon.
 */
export function createHostAwakeClock(): { now: AwakeClock; stop: () => void } {
  let heartbeatAt = Date.now()
  let asleepMs = 0
  const unbookedSleep = (now: number): number =>
    Math.max(0, now - heartbeatAt - HEARTBEAT_MS - SLEEP_SLACK_MS)
  const timer = setInterval(() => {
    const now = Date.now()
    asleepMs += unbookedSleep(now)
    heartbeatAt = now
  }, HEARTBEAT_MS)
  timer.unref?.()
  return {
    // Before the first heartbeat after a wake, the open gap already counts as sleep.
    now: () => {
      const now = Date.now()
      return now - asleepMs - unbookedSleep(now)
    },
    stop: () => clearInterval(timer)
  }
}

let shared: AwakeClock | null = null

/** The process-wide awake clock, started on first use. */
export function hostAwakeClock(): number {
  shared ??= createHostAwakeClock().now
  return shared()
}
