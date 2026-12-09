import { closeTestStores, createStore, testState } from '../persistence/persistence-test-harness'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { startedAutomationService, tickAt } from './automation-service-tick.test-fixture'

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

describe('AutomationService dark wake deferral', () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'orca-automations-test-'))
    vi.useFakeTimers()
  })

  afterEach(async () => {
    await closeTestStores()
    vi.useRealTimers()
    rmSync(testState.dir, { recursive: true, force: true })
  })

  it('holds a due run through a dark wake and dispatches it on the full wake within its grace', async () => {
    vi.setSystemTime(new Date('2026-12-09T00:30:00Z'))
    const store = await createStore()
    store.addRepo({ id: 'r1', path: '/repo', displayName: 'test', badgeColor: '#fff', addedAt: 1 })
    const automation = store.createAutomation({
      name: 'Watchdog',
      prompt: 'Check the agents',
      agentId: 'codex',
      projectId: 'r1',
      workspaceMode: 'existing',
      workspaceId: 'r1::wt1',
      timezone: 'UTC',
      rrule: 'FREQ=HOURLY;BYMINUTE=40',
      dtstart: new Date('2026-12-08T00:00:00Z').getTime(),
      missedRunGraceMinutes: 30
    })
    const launch = vi.fn(async () => ({ workspaceId: 'wt-1', terminalSessionId: 'tab-1' }))
    let darkWake = true
    const service = startedAutomationService(store, launch, async () => darkWake)

    await tickAt('2026-12-09T01:50:00Z')
    expect(store.listAutomationRuns(automation.id)).toEqual([])
    expect(launch).not.toHaveBeenCalled()

    darkWake = false
    await tickAt('2026-12-09T02:04:00Z')
    await vi.waitFor(() => expect(launch).toHaveBeenCalledTimes(1))
    expect(store.listAutomationRuns(automation.id)).toMatchObject([
      { status: 'dispatched', scheduledFor: new Date('2026-12-09T01:40:00Z').getTime() }
    ])
    service.stop()
  })
})
