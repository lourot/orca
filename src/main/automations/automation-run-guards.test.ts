/**
 * The two scheduler-decided reasons an occurrence is skipped: the automation ran too
 * recently, and a previous run has not finished. Both replace a precheck command that
 * silently skipped every run for a day, so what is under test is mostly the ways a guard
 * can wedge a schedule rather than the happy path.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Repo } from '../../shared/repository/repo-types'
import type {
  Automation,
  AutomationCreateInput
} from '../../shared/automations/automation-definition'
import { removeTreeSync } from '../../shared/file-write/windows-transient-lock-removal'
import type { Store } from '../persistence/loading-store/store'
import { closeTestStores, createStore, testState } from '../persistence/persistence-test-harness'
import { AutomationService } from './automation-service'
import { isRunSessionLive, isWorkspaceAgentOpen } from './automation-run-guards'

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

const makeRepo = (): Repo => ({
  id: 'r1',
  path: '/repo',
  displayName: 'test',
  badgeColor: '#fff',
  addedAt: 1
})

const at = (iso: string): number => new Date(iso).getTime()

/** Hourly on the hour, so occurrence times are timezone-independent, against a workspace
 *  the target resolver accepts — otherwise every run would refuse before reaching a guard. */
async function seedAutomation(overrides: Partial<AutomationCreateInput> = {}): Promise<{
  store: Store
  automation: Automation
}> {
  const store = await createStore()
  store.addRepo(makeRepo())
  const automation = store.createAutomation({
    name: 'Guarded',
    prompt: 'Run it',
    agentId: 'claude',
    projectId: 'r1',
    workspaceMode: 'existing',
    workspaceId: 'r1::wt1',
    timezone: 'UTC',
    rrule: '0 * * * *',
    dtstart: at('2026-05-12T00:00:00Z'),
    skipWhileRunActive: false,
    ...overrides
  })
  // fork: upstream spreads an hourly run by an id-derived delay of up to 3 minutes; pin it so occurrences start on the tick.
  vi.spyOn(store, 'getAutomationScheduleSpreadMs').mockReturnValue(0)
  return { store, automation }
}

const TICK_MS = 60_000

/** A started service whose launches succeed. The launcher reports ready only after start(), so
 *  start's catch-up pass evaluates nothing and each pass is one explicit tick. */
let lastStore: Store | null = null
const startedServices: AutomationService[] = []

type Launch = NonNullable<ConstructorParameters<typeof AutomationService>[1]>['terminalLauncher']

function attachedService(
  store: Store,
  probes: Partial<ConstructorParameters<typeof AutomationService>[1]> = {},
  launch: NonNullable<Launch>['launch'] = async () => ({
    workspaceId: 'r1::wt1',
    terminalSessionId: 'tab-1'
  })
): AutomationService {
  lastStore = store
  let ready = false
  const service = new AutomationService(store, {
    tickMs: TICK_MS,
    terminalLauncher: { launch, available: () => ready },
    ...probes
  })
  service.start()
  startedServices.push(service)
  ready = true
  return service
}

/** Exactly one scheduler tick at `when`, then every launch it admitted has settled. */
async function passAt(service: AutomationService, when: string): Promise<void> {
  vi.setSystemTime(new Date(when).getTime() - TICK_MS)
  await vi.advanceTimersByTimeAsync(TICK_MS)
  await settleLanes(service)
}

/** Lanes queue behind detached launches, so an empty lane operation waits for them. */
async function settleLanes(service: AutomationService): Promise<void> {
  for (let pass = 0; pass < 3; pass += 1) {
    await vi.advanceTimersByTimeAsync(0)
    for (const automation of lastStore?.listAutomations() ?? []) {
      await service.runInAutomationLane(automation.id, async () => undefined)
    }
  }
}

const nextRunAt = (store: Store, automationId: string): number =>
  store.listAutomations().find((entry) => entry.id === automationId)?.nextRunAt ?? 0

const newestRun = (store: Store, automationId: string) => store.listAutomationRuns(automationId)[0]

/** What a real executor reports back. Only `dispatched` moves the cooldown clock, which is
 *  the whole reason the clock is not `lastRunAt`. */
function reportRunStatus(
  store: Store,
  automationId: string,
  status: 'dispatching' | 'dispatched' | 'completed' | 'skipped_unavailable'
): void {
  store.updateAutomationRun({
    runId: newestRun(store, automationId).id,
    status,
    workspaceId: 'r1::wt1',
    error: null
  })
}

/** Dispatch one occurrence and let it finish, leaving only `lastDispatchedAt` behind. */
async function runOnce(
  store: Store,
  service: AutomationService,
  automation: Automation,
  when: string
): Promise<void> {
  await passAt(service, when)
  reportRunStatus(store, automation.id, 'dispatched')
  reportRunStatus(store, automation.id, 'completed')
}

describe('automation run guards', () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'orca-run-guards-test-'))
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-05-13T08:00:00Z'))
  })

  afterEach(async () => {
    for (const service of startedServices.splice(0)) {
      service.stop()
    }
    await closeTestStores()
    vi.useRealTimers()
    removeTreeSync(testState.dir)
  })

  it('skips an occurrence inside the cooldown window', async () => {
    const { store, automation } = await seedAutomation({ minMinutesSinceLastRun: 180 })
    const service = attachedService(store)

    await runOnce(store, service, automation, '2026-05-13T09:01:00Z')
    await passAt(service, '2026-05-13T10:01:00Z')

    expect(newestRun(store, automation.id).status).toBe('skipped_cooldown')
  })

  it('dispatches an occurrence past the cooldown window', async () => {
    const { store, automation } = await seedAutomation({ minMinutesSinceLastRun: 180 })
    const service = attachedService(store)

    await runOnce(store, service, automation, '2026-05-13T09:01:00Z')
    await passAt(service, '2026-05-13T12:01:00Z')

    expect(newestRun(store, automation.id).status).toBe('dispatched')
  })

  // The bug this whole feature replaces: the previous precheck-based cooldown reset its own
  // clock on every skip, so after the first skip the automation never ran again.
  it('does not let a cooldown skip extend the cooldown', async () => {
    const { store, automation } = await seedAutomation({ minMinutesSinceLastRun: 180 })
    const service = attachedService(store)

    await runOnce(store, service, automation, '2026-05-13T09:01:00Z')
    await passAt(service, '2026-05-13T10:01:00Z')
    await passAt(service, '2026-05-13T11:01:00Z')
    await passAt(service, '2026-05-13T12:01:00Z')

    expect(newestRun(store, automation.id).status).toBe('dispatched')
  })

  // Same clock confusion from the other side: a skip stamps `lastRunAt`, so a cooldown
  // reading that field would start counting from a run that never launched an agent.
  it('does not start a cooldown from a run that never dispatched', async () => {
    const { store, automation } = await seedAutomation({ minMinutesSinceLastRun: 180 })
    const launch = vi
      .fn<NonNullable<Launch>['launch']>()
      .mockRejectedValueOnce(new Error('no terminal'))
      .mockResolvedValue({ workspaceId: 'r1::wt1', terminalSessionId: 'tab-1' })
    const service = attachedService(store, {}, launch)

    await passAt(service, '2026-05-13T09:01:00Z')
    expect(newestRun(store, automation.id).status).toBe('dispatch_failed')
    await passAt(service, '2026-05-13T10:01:00Z')

    expect(newestRun(store, automation.id).status).toBe('dispatched')
  })

  it('runs a manual request while the cooldown is in force', async () => {
    const { store, automation } = await seedAutomation({ minMinutesSinceLastRun: 180 })
    const service = attachedService(store)

    await runOnce(store, service, automation, '2026-05-13T09:01:00Z')
    vi.setSystemTime(new Date('2026-05-13T10:01:00Z'))
    await service.runNow(automation.id)
    await settleLanes(service)

    expect(newestRun(store, automation.id)).toMatchObject({
      status: 'dispatched',
      trigger: 'manual'
    })
  })

  it('folds repeated cooldown skips into one record', async () => {
    const { store, automation } = await seedAutomation({ minMinutesSinceLastRun: 300 })
    const service = attachedService(store)

    await runOnce(store, service, automation, '2026-05-13T09:01:00Z')
    await passAt(service, '2026-05-13T10:01:00Z')
    await passAt(service, '2026-05-13T11:01:00Z')
    await passAt(service, '2026-05-13T12:01:00Z')

    const skips = store
      .listAutomationRuns(automation.id)
      .filter((run) => run.status === 'skipped_cooldown')
    expect(skips).toHaveLength(1)
    expect(skips[0].occurrenceCount).toBe(3)
  })

  it('skips an occurrence while a previous run is still active', async () => {
    const { store, automation } = await seedAutomation({ skipWhileRunActive: true })
    const service = attachedService(store)

    await passAt(service, '2026-05-13T09:01:00Z')
    reportRunStatus(store, automation.id, 'dispatched')
    await passAt(service, '2026-05-13T10:01:00Z')

    expect(newestRun(store, automation.id).status).toBe('skipped_run_active')
  })

  it('starts an overlapping occurrence when the guard is opted out', async () => {
    const { store, automation } = await seedAutomation({ skipWhileRunActive: false })
    const service = attachedService(store)

    await passAt(service, '2026-05-13T09:01:00Z')
    reportRunStatus(store, automation.id, 'dispatched')
    await passAt(service, '2026-05-13T10:01:00Z')

    expect(newestRun(store, automation.id).status).toBe('dispatched')
  })

  // The guard defaults on, so an unbounded version turns one stalled dispatch -- or any
  // crashed-session row an existing store already holds -- into a dead automation.
  it.each([
    ['a dispatch that never reported back', 'dispatched' as const, '2026-05-14T10:01:00Z'],
    ['a handoff the executor dropped', 'dispatching' as const, '2026-05-13T10:01:00Z']
  ])('stops blocking on %s', async (_label, reported, when) => {
    const { store, automation } = await seedAutomation({ skipWhileRunActive: true })
    const service = attachedService(store)

    await passAt(service, '2026-05-13T09:01:00Z')
    if (reported) {
      reportRunStatus(store, automation.id, reported)
    }
    await passAt(service, when)

    // A second row proves the stale run was stepped over rather than still being the newest.
    expect(store.listAutomationRuns(automation.id)).toHaveLength(2)
    expect(newestRun(store, automation.id).status).toBe('dispatched')
  })

  it('refuses a manual request while a previous run is still active', async () => {
    const { store, automation } = await seedAutomation({ skipWhileRunActive: true })
    const service = attachedService(store)

    await passAt(service, '2026-05-13T09:01:00Z')
    reportRunStatus(store, automation.id, 'dispatched')
    vi.setSystemTime(new Date('2026-05-13T10:01:00Z'))
    const run = await service.runNow(automation.id)

    expect(run).toMatchObject({ status: 'skipped_run_active', trigger: 'manual' })
  })

  // Without this the tick re-evaluates the same occurrence every 60s forever, which is the
  // silent signature the original incident had.
  it.each([
    ['cooldown', { minMinutesSinceLastRun: 180 }, true, 'skipped_cooldown'],
    ['an active run', { skipWhileRunActive: true }, false, 'skipped_run_active']
  ])(
    'advances nextRunAt past an occurrence skipped for %s',
    async (_label, overrides, finish, skipStatus) => {
      const { store, automation } = await seedAutomation(overrides)
      const service = attachedService(store)

      await passAt(service, '2026-05-13T09:01:00Z')
      reportRunStatus(store, automation.id, 'dispatched')
      if (finish) {
        reportRunStatus(store, automation.id, 'completed')
      }
      const beforeSkip = nextRunAt(store, automation.id)
      await passAt(service, '2026-05-13T10:01:00Z')

      expect(newestRun(store, automation.id).status).toBe(skipStatus)
      expect(nextRunAt(store, automation.id)).toBeGreaterThan(beforeSkip)
    }
  )

  describe('skip while session open', () => {
    const PANE_KEY = 'tab-1:3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e'

    /** Dispatches one occurrence into a terminal and lets the run finish; the pane stays open. */
    async function runIntoTerminal(
      store: Store,
      service: AutomationService,
      automation: Automation,
      when: string
    ): Promise<void> {
      await passAt(service, when)
      store.updateAutomationRun({
        runId: newestRun(store, automation.id).id,
        status: 'dispatched',
        workspaceId: 'r1::wt1',
        terminalPaneKey: PANE_KEY,
        terminalPtyId: 'pty-1',
        error: null
      })
      reportRunStatus(store, automation.id, 'completed')
    }

    function probedService(store: Store, openPaneKeys: Set<string> | null): AutomationService {
      return attachedService(
        store,
        openPaneKeys
          ? { isRunSessionOpen: async (run) => openPaneKeys.has(run.terminalPaneKey ?? '') }
          : {}
      )
    }

    it.each([
      ['skips while its session is open', true, new Set([PANE_KEY]), 'skipped_run_active'],
      ['runs once its session is closed', true, new Set<string>(), 'dispatched'],
      ['runs when the setting is off', false, new Set([PANE_KEY]), 'dispatched'],
      ['runs when no host can see panes', true, null, 'dispatched']
    ])('%s', async (_label, skipWhileSessionOpen, openPaneKeys, expected) => {
      const { store, automation } = await seedAutomation({ skipWhileSessionOpen })
      const service = probedService(store, openPaneKeys)

      await runIntoTerminal(store, service, automation, '2026-05-13T09:01:00Z')
      await passAt(service, '2026-05-13T10:01:00Z')

      expect(newestRun(store, automation.id).status).toBe(expected)
      if (expected === 'skipped_run_active') {
        expect(newestRun(store, automation.id).errorCode).toBe('skippedSessionOpen')
      }
    })

    it('folds repeated open-session skips into one record', async () => {
      const { store, automation } = await seedAutomation({ skipWhileSessionOpen: true })
      const service = probedService(store, new Set([PANE_KEY]))

      await runIntoTerminal(store, service, automation, '2026-05-13T09:01:00Z')
      await passAt(service, '2026-05-13T10:01:00Z')
      await passAt(service, '2026-05-13T11:01:00Z')

      const skips = store
        .listAutomationRuns(automation.id)
        .filter((run) => run.status === 'skipped_run_active')
      expect(skips).toHaveLength(1)
      expect(skips[0].occurrenceCount).toBe(2)
    })

    it('refuses a manual request while its session is open', async () => {
      const { store, automation } = await seedAutomation({ skipWhileSessionOpen: true })
      const service = probedService(store, new Set([PANE_KEY]))

      await runIntoTerminal(store, service, automation, '2026-05-13T09:01:00Z')
      vi.setSystemTime(new Date('2026-05-13T09:30:00Z'))
      const run = await service.runNow(automation.id)

      expect(run).toMatchObject({
        status: 'skipped_run_active',
        errorCode: 'skippedSessionOpen',
        trigger: 'manual'
      })
    })
  })

  describe('skip while any agent is open', () => {
    function agentProbedService(
      store: Store,
      openWorktrees: Set<string> | null
    ): AutomationService {
      return attachedService(
        store,
        openWorktrees
          ? { isWorkspaceAgentOpen: async (worktreeId) => openWorktrees.has(worktreeId) }
          : {}
      )
    }

    it.each([
      [
        'skips while an agent is open in its workspace',
        true,
        new Set(['r1::wt1']),
        'skipped_run_active'
      ],
      ['runs when the agent is in another workspace', true, new Set(['r1::wt2']), 'dispatched'],
      ['runs when no agent is open', true, new Set<string>(), 'dispatched'],
      ['runs when the setting is off', false, new Set(['r1::wt1']), 'dispatched'],
      ['runs when no host can see agents', true, null, 'dispatched']
    ])('%s', async (_label, skipWhileAgentOpen, openWorktrees, expected) => {
      const { store, automation } = await seedAutomation({ skipWhileAgentOpen })
      const service = agentProbedService(store, openWorktrees)

      await passAt(service, '2026-05-13T09:01:00Z')

      expect(newestRun(store, automation.id).status).toBe(expected)
      if (expected === 'skipped_run_active') {
        expect(newestRun(store, automation.id).errorCode).toBe('skippedAgentOpen')
      }
    })

    it('folds repeated open-agent skips into one record', async () => {
      const { store, automation } = await seedAutomation({ skipWhileAgentOpen: true })
      const service = agentProbedService(store, new Set(['r1::wt1']))

      await passAt(service, '2026-05-13T09:01:00Z')
      await passAt(service, '2026-05-13T10:01:00Z')

      const skips = store.listAutomationRuns(automation.id)
      expect(skips).toHaveLength(1)
      expect(skips[0]).toMatchObject({ status: 'skipped_run_active', occurrenceCount: 2 })
    })

    // A probe that cannot see an agent must never silence the schedule.
    it.each([
      ['open', true],
      ['none', false],
      ['unknown', false]
    ] as const)('maps a workspace verdict of %s to blocking=%s', async (verdict, expected) => {
      const runtime = { readWorkspaceAgentOpen: async () => verdict }
      expect(await isWorkspaceAgentOpen(runtime, 'r1::wt1', null)).toBe(expected)
    })

    it.each([
      ['live', true],
      ['sleeping', true],
      ['none', false],
      ['unknown', false]
    ] as const)('maps a pane verdict of %s to open=%s', async (verdict, expected) => {
      const runtime = { readPaneAgentOpen: async () => verdict }
      const run = { terminalPaneKey: 'tab:leaf', workspaceId: 'r1::wt1' }
      expect(await isRunSessionLive(runtime, run)).toBe(expected)
    })

    it('lets Run now start beside an open agent', async () => {
      const { store, automation } = await seedAutomation({ skipWhileAgentOpen: true })
      const service = agentProbedService(store, new Set(['r1::wt1']))
      vi.setSystemTime(new Date('2026-05-13T09:30:00Z'))

      const run = await service.runNow(automation.id)

      expect(run.status).not.toBe('skipped_run_active')
      expect(run.trigger).toBe('manual')
    })
  })
})
