import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  LAUNCH_EXEC_GRACE_MS,
  holdLaunch,
  isLaunchHeldSince,
  isLaunchStarting,
  recordFreshLaunch,
  retireLaunch,
  retireReplacedLaunch
} from './launch-evidence'
import type { PtyLaunchFacts } from './launch-evidence'

const launch = {
  agent: 'antigravity',
  token: 'token-1',
  config: { agentArgs: '', agentEnv: {} }
} as const

function freshLaunchPty(): PtyLaunchFacts {
  const pty: PtyLaunchFacts = { incarnationId: 'inc-1' }
  recordFreshLaunch(pty, launch)
  return pty
}

describe('isLaunchStarting', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('vouches for a fresh launch of the same agent only', () => {
    const pty = freshLaunchPty()
    expect(isLaunchStarting(pty, 'antigravity')).toBe(true)
    expect(isLaunchStarting(pty, 'codex')).toBe(false)
  })

  it('stops once the launch retires', () => {
    const pty = freshLaunchPty()
    retireLaunch(pty)
    expect(isLaunchStarting(pty, 'antigravity')).toBe(false)
  })

  it('stops 10 s after the launch', () => {
    vi.useFakeTimers()
    const pty = freshLaunchPty()
    vi.advanceTimersByTime(10_000)
    expect(isLaunchStarting(pty, 'antigravity')).toBe(false)
  })

  it('ignores a launch a reattach held, which has no start time', () => {
    const pty: PtyLaunchFacts = { incarnationId: 'inc-1' }
    holdLaunch(pty, 'inc-1', launch)
    expect(isLaunchStarting(pty, 'antigravity')).toBe(false)
  })

  it('keeps a slow exec within the exit-proof grace awaiting only its own live launch', () => {
    vi.useFakeTimers()
    const pty = freshLaunchPty()
    vi.advanceTimersByTime(20_000)
    expect(isLaunchStarting(pty, 'antigravity', LAUNCH_EXEC_GRACE_MS)).toBe(true)
    expect(isLaunchStarting(pty, 'codex', LAUNCH_EXEC_GRACE_MS)).toBe(false)

    const replaced = freshLaunchPty()
    retireReplacedLaunch(replaced, 'inc-2')
    expect(isLaunchStarting(replaced, 'antigravity', LAUNCH_EXEC_GRACE_MS)).toBe(false)

    const ended = freshLaunchPty()
    retireLaunch(ended)
    expect(isLaunchStarting(ended, 'antigravity', LAUNCH_EXEC_GRACE_MS)).toBe(false)

    vi.advanceTimersByTime(LAUNCH_EXEC_GRACE_MS - 20_000)
    expect(isLaunchStarting(pty, 'antigravity', LAUNCH_EXEC_GRACE_MS)).toBe(false)
  })
})

describe('isLaunchHeldSince', () => {
  it('vouches only for the live launch an identity recorded after it started describes', () => {
    const live = freshLaunchPty()
    const replaced = freshLaunchPty()
    retireReplacedLaunch(replaced, 'inc-2')
    const ended = freshLaunchPty()
    retireLaunch(ended)
    const reattached: PtyLaunchFacts = { incarnationId: 'inc-1' }
    holdLaunch(reattached, 'inc-1', launch)
    const seededAt = Date.now()

    expect({
      live: isLaunchHeldSince(live, 'antigravity', seededAt),
      seededBeforeLaunch: isLaunchHeldSince(live, 'antigravity', seededAt - 60_000),
      otherAgent: isLaunchHeldSince(live, 'codex', seededAt),
      replaced: isLaunchHeldSince(replaced, 'antigravity', seededAt),
      ended: isLaunchHeldSince(ended, 'antigravity', seededAt),
      reattached: isLaunchHeldSince(reattached, 'antigravity', seededAt)
    }).toEqual({
      live: true,
      seededBeforeLaunch: false,
      otherAgent: false,
      replaced: false,
      ended: false,
      reattached: false
    })
  })
})
