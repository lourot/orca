import { describe, expect, it, vi } from 'vitest'
import type { AutomationRun } from '../../shared/automations/history/automation-run'
import {
  RUN_TERMINAL_GRACE_MS,
  createRunTerminalRetention,
  type RunTerminalRetentionDeps
} from './terminal-retention/run-terminal-retention'

function pagedRun(id: string, createdAt: number): AutomationRun {
  return {
    id,
    automationId: 'automation-1',
    runContext: null,
    sourceContext: null,
    title: id,
    scheduledFor: createdAt,
    status: 'completed',
    trigger: 'scheduled',
    workspaceId: 'wt-1',
    sessionKind: 'terminal',
    chatSessionId: null,
    terminalSessionId: `tab-${id}`,
    terminalPaneKey: `tab-${id}:leaf`,
    terminalPtyId: `pty-${id}`,
    outputSnapshot: null,
    precheckResult: null,
    usage: null,
    error: null,
    startedAt: createdAt,
    dispatchedAt: createdAt,
    createdAt
  } as AutomationRun
}

function harness(options: {
  keepRunSessionOpen?: (run: AutomationRun) => boolean
  terminalClientUse?: RunTerminalRetentionDeps['terminalClientUse']
  runTerminalAlive?: RunTerminalRetentionDeps['runTerminalAlive']
}) {
  // Four completed unused runs: the three newest are protected by the keep count.
  const runs = [pagedRun('oldest', 1), pagedRun('r2', 2), pagedRun('r3', 3), pagedRun('r4', 4)]
  let clock = 0
  const closed: string[] = []
  const forgotten: string[] = []
  const deps: RunTerminalRetentionDeps = {
    listRuns: () => runs,
    terminalClientUse: options.terminalClientUse ?? (() => 'unused'),
    runTerminalAlive: options.runTerminalAlive ?? (() => true),
    runPaneKept: () => false,
    shellAloneAtPrompt: async () => true,
    closeRunTerminal: async (run) => {
      closed.push(run.id)
      return true
    },
    runOwnsWorkspace: () => false,
    sleepRunWorkspace: vi.fn(async () => true),
    forgetRunTerminal: async (run) => {
      forgotten.push(run.id)
    },
    inAutomationLane: (_automationId, operation) => operation(),
    keepRunSessionOpen: options.keepRunSessionOpen,
    now: () => clock
  }
  const retention = createRunTerminalRetention(deps)
  return {
    retention,
    closed,
    forgotten,
    advance: (ms: number) => {
      clock += ms
    }
  }
}

const keepOldest = (run: AutomationRun): boolean => run.id === 'oldest'

describe('run terminal retention keepRunSessionOpen', () => {
  it('sweep preserves a kept-open session past grace and the keep count', async () => {
    const h = harness({ keepRunSessionOpen: keepOldest })
    await h.retention.sweep()
    h.advance(RUN_TERMINAL_GRACE_MS + 1)
    await h.retention.sweep()
    expect(h.closed).toEqual([])
    expect(h.forgotten).toEqual([])
  })

  it('sweep closes the otherwise eligible oldest pane when the callback says false', async () => {
    const h = harness({ keepRunSessionOpen: () => false })
    await h.retention.sweep()
    h.advance(RUN_TERMINAL_GRACE_MS + 1)
    await h.retention.sweep()
    expect(h.closed).toEqual(['oldest'])
    expect(h.forgotten).toEqual(['oldest'])
  })

  it('drain preserves a kept-open session even though drain bypasses grace and keep count', async () => {
    const h = harness({ keepRunSessionOpen: keepOldest })
    await h.retention.drain()
    expect(h.closed).toEqual(['r4', 'r3', 'r2'])
    expect(h.closed).not.toContain('oldest')
  })

  it('drain closes every unused pane when the callback says false', async () => {
    const h = harness({ keepRunSessionOpen: () => false })
    await h.retention.drain()
    expect(h.closed).toEqual(['r4', 'r3', 'r2', 'oldest'])
  })

  it('keeps unknown-use and foreign-PTY panes regardless of the callback', async () => {
    const unknownUse = harness({
      keepRunSessionOpen: () => false,
      terminalClientUse: () => 'unknown'
    })
    await unknownUse.retention.drain()
    expect(unknownUse.closed).toEqual([])

    const foreign = harness({ keepRunSessionOpen: () => false, runTerminalAlive: () => false })
    await foreign.retention.drain()
    expect(foreign.closed).toEqual([])
  })
})
