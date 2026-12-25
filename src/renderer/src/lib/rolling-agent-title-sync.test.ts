import { createStore } from 'zustand/vanilla'
import { useAppStore } from '@/store'
import { withStatusTransaction } from '@/store/status-transaction/status-transaction-boundary'
import { describe, expect, it, vi } from 'vitest'

const runtimeOwner = vi.hoisted(() => ({ environmentId: null as string | null }))
vi.mock('@/lib/workspace/ownership/resolve-owner', () => ({
  resolveOwner: () =>
    runtimeOwner.environmentId
      ? {
          kind: 'resolved',
          owner: {
            endpoint: { kind: 'environment', environmentId: runtimeOwner.environmentId },
            at: 'local'
          }
        }
      : { kind: 'resolved', owner: { endpoint: { kind: 'self' }, at: 'local' } }
}))
import type { AgentStatusEntry } from '../../../shared/agent-status/contracts/agent-status-types'
import { getDefaultSettings } from '../../../shared/orca-profiles/constants'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type {
  RollingAgentTitleArgs,
  RollingAgentTitleResult
} from '../../../shared/rolling-agent-title'
import type { Tab } from '../../../shared/workspace-layout/tab-groups/tab-types'
import type { TerminalTab } from '../../../shared/workspace-layout/terminal-tab-types'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import {
  ROLLING_TITLE_MIN_INTERVAL_MS,
  startRollingAgentTitleSync
} from './rolling-agent-title-sync'

const WORKTREE_ID = 'repo-1::/repo/wt'
const PANE_KEY = 'tab-1:leaf-1'

/**
 * Drains pending microtasks INCLUDING the in-flight guard's `finally`. Waiting
 * on the write alone leaves the guard set, which would throttle the next turn
 * on its own and hide a broken interval check.
 */
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function terminalTab(overrides: Partial<TerminalTab> = {}): TerminalTab {
  return {
    id: 'tab-1',
    ptyId: null,
    worktreeId: WORKTREE_ID,
    title: '✳ Investigate replay bug',
    customTitle: null,
    color: null,
    sortOrder: 0,
    createdAt: 1,
    ...overrides
  }
}

function structuredTab(overrides: Partial<Tab> = {}): Tab {
  return {
    id: 'structured-tab-1',
    entityId: 'session-1',
    groupId: 'group-1',
    worktreeId: WORKTREE_ID,
    contentType: 'agent-session',
    label: 'Codex Chat',
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 1,
    agentSessionAgent: 'codex',
    ...overrides
  }
}

function makeHarness(
  args: {
    enabled?: boolean
    structured?: boolean
    tab?: Partial<TerminalTab>
    /** Prompts of the pane's earlier states, oldest first, as after a renderer reload. */
    history?: string[]
    generate?: (index: number) => Promise<RollingAgentTitleResult>
  } = {}
) {
  const writes: { tabId: string; title: string | null }[] = []
  let clock = 1_000_000
  let generateCalls = 0
  const timers: { fn: () => void; ms: number; cancelled: boolean; ran: boolean }[] = []
  const structuredSession = structuredTab()

  const statusEntry: AgentStatusEntry = {
    state: 'working' as const,
    prompt: 'Make the sidebar label follow the conversation',
    updatedAt: 1,
    stateStartedAt: 1,
    agentType: args.structured ? 'codex' : 'claude',
    paneKey: PANE_KEY,
    tabId: args.structured ? structuredSession.id : 'tab-1',
    worktreeId: WORKTREE_ID,
    stateHistory: (args.history ?? []).map((prompt, index) => ({
      state: 'done' as const,
      prompt,
      startedAt: index
    }))
  }

  const settings: GlobalSettings = {
    ...getDefaultSettings('/tmp'),
    tabRollingAgentTitle: args.enabled !== false
  }

  const store = createStore(
    withStatusTransaction(() => ({
      ...useAppStore.getInitialState(),
      settings,
      agentStatusByPaneKey: acceptedAgentStatuses([[PANE_KEY, statusEntry]]),
      tabsByWorktree: { [WORKTREE_ID]: args.structured ? [] : [terminalTab(args.tab)] },
      unifiedTabsByWorktree: {
        [WORKTREE_ID]: args.structured ? [structuredSession] : []
      },
      setRollingAgentTitles: (updates: readonly { tabId: string; title: string | null }[]) => {
        writes.push(...updates)
        store.setState((state) => ({
          tabsByWorktree: {
            [WORKTREE_ID]: state.tabsByWorktree[WORKTREE_ID].map((tab: TerminalTab) => {
              const update = updates.find((candidate) => candidate.tabId === tab.id)
              return update ? { ...tab, rollingTitle: update.title } : tab
            })
          },
          unifiedTabsByWorktree: {
            [WORKTREE_ID]: state.unifiedTabsByWorktree[WORKTREE_ID].map((tab: Tab) => {
              const update = updates.find((candidate) => candidate.tabId === tab.id)
              return update ? { ...tab, rollingLabel: update.title } : tab
            })
          }
        }))
      }
    }))
  )

  const generateTitle = vi.fn(async (_args: RollingAgentTitleArgs) => {
    generateCalls += 1
    return args.generate
      ? await args.generate(generateCalls)
      : ({ success: true, title: `Rolling ${generateCalls}` } satisfies RollingAgentTitleResult)
  })

  return {
    writes,
    generateTitle,
    advance: (ms: number) => {
      clock += ms
    },
    /** Delays of the timers still armed. */
    armedTimers: () => timers.filter((timer) => !timer.cancelled && !timer.ran).map((t) => t.ms),
    /** Fires every armed timer, as if its delay elapsed. */
    fireTimers: () => {
      for (const timer of timers.filter((candidate) => !candidate.cancelled && !candidate.ran)) {
        timer.ran = true
        timer.fn()
      }
    },
    /** Push the pane into a new `done` turn, as a real status update would. */
    completeTurn: (stateStartedAt = 2, prompt?: string) => {
      store.setState(({ agentStatusByPaneKey }) => ({
        agentStatusByPaneKey: agentStatusByPaneKey.replace([
          [
            PANE_KEY,
            {
              ...agentStatusByPaneKey.get(PANE_KEY)!,
              ...(prompt ? { prompt } : {}),
              state: 'done',
              stateStartedAt,
              lastCompletedAssistantMessage: 'Added the resolver tier.'
            }
          ]
        ])
      }))
    },
    patchTab: (patch: Partial<TerminalTab> | Partial<Tab>) => {
      store.setState((state) => ({
        tabsByWorktree: {
          [WORKTREE_ID]: args.structured
            ? state.tabsByWorktree[WORKTREE_ID]
            : state.tabsByWorktree[WORKTREE_ID].map((tab: TerminalTab) => ({ ...tab, ...patch }))
        },
        unifiedTabsByWorktree: {
          [WORKTREE_ID]: args.structured
            ? state.unifiedTabsByWorktree[WORKTREE_ID].map((tab: Tab) => ({ ...tab, ...patch }))
            : state.unifiedTabsByWorktree[WORKTREE_ID]
        }
      }))
    },
    setEnabled: (enabled: boolean) => {
      store.setState({ settings: { ...settings, tabRollingAgentTitle: enabled } })
    },
    start: () =>
      startRollingAgentTitleSync({
        getState: store.getState,
        subscribe: store.subscribe,
        generateTitle,
        now: () => clock,
        schedule: (fn, ms) => {
          const timer = { fn, ms, cancelled: false, ran: false }
          timers.push(timer)
          return () => {
            timer.cancelled = true
          }
        }
      })
  }
}

describe('startRollingAgentTitleSync', () => {
  it('generates a title when a turn finishes and writes it to the tab', async () => {
    const harness = makeHarness()
    harness.start()
    harness.completeTurn()
    await flush()
    expect(harness.generateTitle).toHaveBeenCalledWith({
      worktreePath: '/repo/wt',
      openingRequest: 'Make the sidebar label follow the conversation',
      turns: [
        {
          prompt: 'Make the sidebar label follow the conversation',
          assistantMessage: 'Added the resolver tier.'
        }
      ]
    })
    expect(harness.writes).toEqual([{ tabId: 'tab-1', title: 'Rolling 1' }])
  })

  it('ignores a metadata update to a completed turn even after the throttle expires', async () => {
    const harness = makeHarness()
    harness.start()
    harness.completeTurn(2)
    await flush()
    harness.advance(ROLLING_TITLE_MIN_INTERVAL_MS)
    harness.completeTurn(2, 'Refined prompt')
    await flush()
    expect(harness.writes).toEqual([{ tabId: 'tab-1', title: 'Rolling 1' }])
  })

  it("sends the session's own name and the latest turns with their replies", async () => {
    const harness = makeHarness({
      tab: { aiVaultTitle: { agent: 'claude', sessionId: 's-1', title: 'Quit flow audit' } }
    })
    harness.start()
    for (const [index, prompt] of ['One', 'Two', 'Three', 'Four', 'Five'].entries()) {
      harness.completeTurn(index + 2, prompt)
      await flush()
      harness.advance(ROLLING_TITLE_MIN_INTERVAL_MS)
    }
    const last = harness.generateTitle.mock.lastCall?.[0]
    expect({ opening: last?.openingRequest, turns: last?.turns }).toEqual({
      opening: 'Quit flow audit',
      turns: ['Two', 'Three', 'Four', 'Five'].map((prompt) => ({
        prompt,
        assistantMessage: 'Added the resolver tier.'
      }))
    })
  })

  it("fills the window from the pane's earlier prompts when no turn was recorded yet", async () => {
    const harness = makeHarness({ history: ['Older A', 'Older A', 'Older B'] })
    harness.start()
    harness.completeTurn(2, 'Current')
    await flush()
    const call = harness.generateTitle.mock.lastCall?.[0]
    expect({ opening: call?.openingRequest, turns: call?.turns }).toEqual({
      opening: 'Older A',
      turns: [
        { prompt: 'Older A' },
        { prompt: 'Older B' },
        { prompt: 'Current', assistantMessage: 'Added the resolver tier.' }
      ]
    })
  })

  it('generates a rolling label for a native Codex session tab', async () => {
    const harness = makeHarness({ structured: true })
    harness.start()
    harness.completeTurn()
    await flush()
    expect(harness.writes).toEqual([{ tabId: 'structured-tab-1', title: 'Rolling 1' }])
  })

  it('defers a turn inside the interval to its end and runs one after it at once', async () => {
    const harness = makeHarness()
    harness.start()
    harness.completeTurn(2)
    await flush()
    expect(harness.writes).toEqual([{ tabId: 'tab-1', title: 'Rolling 1' }])

    harness.advance(ROLLING_TITLE_MIN_INTERVAL_MS - 1)
    harness.completeTurn(3, 'Talk about birds')
    await flush()
    expect(harness.generateTitle).toHaveBeenCalledTimes(1)
    expect(harness.armedTimers()).toEqual([1])

    harness.advance(1)
    harness.fireTimers()
    await flush()
    expect(harness.generateTitle.mock.lastCall?.[0].turns.at(-1)?.prompt).toBe('Talk about birds')

    harness.advance(ROLLING_TITLE_MIN_INTERVAL_MS)
    harness.completeTurn(4)
    await flush()
    expect({
      calls: harness.generateTitle.mock.calls.length,
      armed: harness.armedTimers()
    }).toEqual({ calls: 3, armed: [] })
  })

  it('titles a burst inside the interval once, from its last turn', async () => {
    const harness = makeHarness()
    harness.start()
    harness.completeTurn(2, 'hello')
    await flush()
    harness.advance(10_000)
    harness.completeTurn(3, 'Birds one')
    harness.advance(10_000)
    harness.completeTurn(4, 'Birds two')
    harness.advance(10_000)
    harness.completeTurn(5, 'Birds three')
    await flush()
    expect(harness.armedTimers()).toEqual([ROLLING_TITLE_MIN_INTERVAL_MS - 10_000])

    harness.advance(ROLLING_TITLE_MIN_INTERVAL_MS)
    harness.fireTimers()
    await flush()
    expect(harness.generateTitle.mock.calls.map(([call]) => call.turns.at(-1)?.prompt)).toEqual([
      'hello',
      'Birds three'
    ])
  })

  it('titles a turn that finished during a generation once the interval has elapsed', async () => {
    let release: (result: RollingAgentTitleResult) => void = () => {}
    const harness = makeHarness({
      generate: (index) =>
        index === 1
          ? new Promise<RollingAgentTitleResult>((resolve) => {
              release = resolve
            })
          : Promise.resolve({ success: true, title: `Rolling ${index}` })
    })
    harness.start()
    harness.completeTurn(2, 'hello')
    harness.completeTurn(3, 'Birds')
    expect(harness.armedTimers()).toEqual([])

    harness.advance(ROLLING_TITLE_MIN_INTERVAL_MS)
    release({ success: true, title: 'Rolling 1' })
    await flush()
    expect(harness.generateTitle.mock.calls.map(([call]) => call.turns.at(-1)?.prompt)).toEqual([
      'hello',
      'Birds'
    ])
  })

  it('cancels a deferred turn when the disposer runs or the setting is turned off', async () => {
    const disposed = makeHarness()
    const stop = disposed.start()
    disposed.completeTurn(2)
    await flush()
    disposed.completeTurn(3)
    stop()

    const disabled = makeHarness()
    disabled.start()
    disabled.completeTurn(2)
    await flush()
    disabled.completeTurn(3)
    disabled.setEnabled(false)

    for (const harness of [disposed, disabled]) {
      harness.advance(ROLLING_TITLE_MIN_INTERVAL_MS)
      harness.fireTimers()
    }
    await flush()
    expect({
      disposed: disposed.generateTitle.mock.calls.length,
      disabled: disabled.generateTitle.mock.calls.length
    }).toEqual({ disposed: 1, disabled: 1 })
  })

  it('throttles after a failure too, so a broken agent config cannot respawn every turn', async () => {
    const harness = makeHarness({
      generate: () => Promise.resolve({ success: false, error: 'no agent configured' })
    })
    harness.start()
    harness.completeTurn(2)
    await flush()
    expect(harness.generateTitle).toHaveBeenCalledTimes(1)

    harness.advance(ROLLING_TITLE_MIN_INTERVAL_MS - 1)
    harness.completeTurn(3)
    await flush()
    expect(harness.generateTitle).toHaveBeenCalledTimes(1)
    expect(harness.writes).toEqual([])
  })

  it('survives a rejected invoke and still throttles, as a stale main bundle does', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const rejections: unknown[] = []
    const onRejection = (event: PromiseRejectionEvent): void => {
      rejections.push(event.reason)
    }
    globalThis.addEventListener?.('unhandledrejection', onRejection)
    const harness = makeHarness({
      generate: () =>
        Promise.reject(new Error("No handler registered for 'agentStatus:generateRollingTitle'"))
    })
    harness.start()
    harness.completeTurn(2)
    await flush()

    harness.advance(ROLLING_TITLE_MIN_INTERVAL_MS - 1)
    harness.completeTurn(3)
    await flush()

    globalThis.removeEventListener?.('unhandledrejection', onRejection)
    expect({
      writes: harness.writes,
      attempts: harness.generateTitle.mock.calls.length,
      unhandled: rejections.length,
      logged: warn.mock.calls.length
    }).toEqual({ writes: [], attempts: 1, unhandled: 0, logged: 1 })
    warn.mockRestore()
  })

  it('never generates for a manually renamed or quick-command tab', async () => {
    const renamed = makeHarness({ tab: { customTitle: 'Payments' } })
    renamed.start()
    renamed.completeTurn()
    const quickCommand = makeHarness({ tab: { quickCommandLabel: 'Run tests' } })
    quickCommand.start()
    quickCommand.completeTurn()
    await flush()
    expect({
      renamed: renamed.generateTitle.mock.calls.length,
      quickCommand: quickCommand.generateTitle.mock.calls.length
    }).toEqual({ renamed: 0, quickCommand: 0 })
  })

  it('discards a result whose tab was renamed during generation', async () => {
    let release: (result: RollingAgentTitleResult) => void = () => {}
    const harness = makeHarness({
      generate: () =>
        new Promise<RollingAgentTitleResult>((resolve) => {
          release = resolve
        })
    })
    harness.start()
    harness.completeTurn()
    expect(harness.generateTitle).toHaveBeenCalledTimes(1)
    harness.patchTab({ customTitle: 'Mine now' })
    release({ success: true, title: 'Rolling 1' })
    await flush()
    expect(harness.writes).toEqual([])
  })

  it('skips generation entirely when the setting is off or the workspace is remote', async () => {
    const disabled = makeHarness({ enabled: false })
    disabled.start()
    disabled.completeTurn()
    const remote = makeHarness()
    remote.start()
    runtimeOwner.environmentId = 'server-1'
    remote.completeTurn()
    runtimeOwner.environmentId = null
    await flush()
    expect({
      disabled: disabled.generateTitle.mock.calls.length,
      remote: remote.generateTitle.mock.calls.length
    }).toEqual({ disabled: 0, remote: 0 })
  })

  it('retires titles it already wrote when the setting is turned off', async () => {
    const harness = makeHarness()
    harness.start()
    harness.completeTurn()
    await flush()
    harness.setEnabled(false)
    expect(harness.writes).toEqual([
      { tabId: 'tab-1', title: 'Rolling 1' },
      { tabId: 'tab-1', title: null }
    ])
  })

  it('stops generating after the returned disposer runs', async () => {
    const harness = makeHarness()
    const stop = harness.start()
    stop()
    harness.completeTurn()
    await flush()
    expect(harness.generateTitle).not.toHaveBeenCalled()
  })
})
