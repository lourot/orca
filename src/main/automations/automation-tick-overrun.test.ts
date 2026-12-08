import { closeTestStores, createStore, testState } from '../persistence/persistence-test-harness'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { AutomationService } from './service'

vi.mock('electron', () => ({
  app: {
    getPath: () => testState.dir
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plaintext: string) => Buffer.from(`encrypted:${plaintext}`, 'utf-8'),
    decryptString: (ciphertext: Buffer) => ciphertext.toString('utf-8').slice('encrypted:'.length)
  }
}))

const TICK_MS = 60_000

async function minuteFixture() {
  const store = await createStore()
  store.addRepo({
    id: 'r1',
    path: '/repo',
    displayName: 'test',
    badgeColor: '#fff',
    addedAt: 1
  })
  const automation = store.createAutomation({
    name: 'Every minute',
    minMinutesSinceLastRun: 0,
    skipWhileRunActive: false,
    skipWhileSessionOpen: false,
    skipWhileAgentOpen: false,
    prompt: 'Check',
    agentId: 'claude',
    projectId: 'r1',
    workspaceMode: 'existing',
    workspaceId: 'r1::wt1',
    timezone: 'UTC',
    rrule: '* * * * *',
    dtstart: new Date('2026-11-09T00:00:00Z').getTime()
  })
  return { store, automation }
}

describe('a scheduler pass that outlasts the tick', () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'orca-automations-overrun-test-'))
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval'] })
  })

  afterEach(async () => {
    await closeTestStores()
    vi.useRealTimers()
    rmSync(testState.dir, { recursive: true, force: true })
  })

  // Why several: the tick's offset in the minute and the stall decide whether the catch-up pass
  // ends before or after the next minute boundary.
  it.each([
    { startAt: '08:00:30', stallMs: 70_000 },
    { startAt: '08:00:55', stallMs: 70_000 },
    { startAt: '08:00:30', stallMs: 95_000 },
    { startAt: '08:00:30', stallMs: 190_000, ticks: 5, expected: ['08:01', '08:04', '08:05'] }
  ])(
    'evaluates the tick that arrived during a pass (start $startAt, stall $stallMs ms)',
    async ({ startAt, stallMs, ticks = 3, expected = ['08:01', '08:02', '08:03'] }) => {
      vi.setSystemTime(new Date(`2026-11-09T${startAt}Z`))
      const { store, automation } = await minuteFixture()
      const flush = store.flushPendingOrThrowAsync.bind(store)
      let stallNextRunWrite = true
      const createRun = vi.spyOn(store, 'createAutomationRun')
      vi.spyOn(store, 'flushPendingOrThrowAsync').mockImplementation(async (options) => {
        if (stallNextRunWrite && createRun.mock.calls.length > 0) {
          stallNextRunWrite = false
          // The first tick's pass is still writing its run when the second tick fires.
          // ast-grep-ignore: test-no-real-time-wait -- runs under vi.useFakeTimers; the stall elapses in fake time
          await new Promise((resolve) => setTimeout(resolve, stallMs))
        }
        return flush(options)
      })
      const service = new AutomationService(store, {
        terminalLauncher: {
          launch: vi.fn(async () => ({ workspaceId: 'wt-1', terminalSessionId: 'tab-1' })),
          available: () => true
        }
      })

      service.start()
      await vi.advanceTimersByTimeAsync(ticks * TICK_MS)
      service.stop()

      const minutes = store
        .listAutomationRuns(automation.id)
        .map((run) => new Date(run.scheduledFor).toISOString().slice(11, 16))
        .sort()
      expect(minutes).toEqual(expected)
    }
  )
  it.each([false, true])('discards queued ticks after stop (restart=%s)', async (restart) => {
    vi.setSystemTime(new Date('2026-11-09T08:00:30Z'))
    const { store, automation } = await minuteFixture()
    const flush = store.flushPendingOrThrowAsync.bind(store)
    const createRun = vi.spyOn(store, 'createAutomationRun')
    let stall = true
    vi.spyOn(store, 'flushPendingOrThrowAsync').mockImplementation(async (options) => {
      if (stall && createRun.mock.calls.length > 0) {
        stall = false
        // ast-grep-ignore: test-no-real-time-wait -- advances only the fake scheduler clock
        await new Promise((resolve) => setTimeout(resolve, 95_000))
      }
      return flush(options)
    })
    let available = true
    const launch = vi.fn(async () => ({ workspaceId: 'wt-1', terminalSessionId: 'tab-1' }))
    const service = new AutomationService(store, {
      terminalLauncher: { launch, available: () => available }
    })
    try {
      service.start()
      await vi.advanceTimersByTimeAsync(2 * TICK_MS)
      service.stop()
      if (restart) {
        available = false
        service.start()
        available = true
      }
      await vi.advanceTimersByTimeAsync(35_000)
      expect(launch).not.toHaveBeenCalled()
      expect(
        store
          .listAutomationRuns(automation.id)
          .map((run) => new Date(run.scheduledFor).toISOString().slice(11, 16))
      ).toEqual(['08:01'])
    } finally {
      service.stop()
    }
  })

  it('recovers on the next tick after a pass fails', async () => {
    vi.setSystemTime(new Date('2026-11-09T08:00:30Z'))
    const { store, automation } = await minuteFixture()
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const service = new AutomationService(store, {
      terminalLauncher: {
        launch: async () => ({ workspaceId: 'wt-1', terminalSessionId: 'tab-1' }),
        available: () => true
      }
    })
    try {
      service.start()
      vi.spyOn(store, 'listAutomations').mockImplementationOnce(() => {
        throw new Error('one failed read')
      })
      await vi.advanceTimersByTimeAsync(TICK_MS)
      expect(store.listAutomationRuns(automation.id).map((run) => run.status)).toEqual([
        'dispatched'
      ])
      expect(error).toHaveBeenCalledWith('[automations] scheduler pass failed', expect.any(Error))
    } finally {
      service.stop()
      error.mockRestore()
    }
  })
})
