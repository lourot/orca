import { describe, expect, it, vi } from 'vitest'
import type { Automation } from '../../../../shared/automations/automation-definition'
import { RuntimeAutomationController } from './runtime-automation-controller'

const existingAutomation = {
  id: 'auto-1',
  name: 'Daily review',
  prompt: 'Review changes',
  precheck: null,
  agentId: 'codex',
  projectId: 'repo-1',
  executionTargetType: 'local',
  executionTargetId: 'local',
  schedulerOwner: 'local_host_service',
  workspaceMode: 'new_per_run',
  workspaceId: null,
  baseBranch: 'main',
  reuseSession: false,
  timezone: 'UTC',
  rrule: 'FREQ=DAILY;BYHOUR=9;BYMINUTE=0',
  dtstart: 1,
  enabled: true,
  nextRunAt: 2,
  missedRunPolicy: 'run_once_within_grace',
  missedRunGraceMinutes: 720,
  createdAt: 1,
  updatedAt: 1
} satisfies Automation

function controller() {
  const store = {
    listAutomations: vi.fn(() => [existingAutomation]),
    updateAutomation: vi.fn((id: string, updates: object) => ({
      ...existingAutomation,
      id,
      ...updates
    }))
  }
  const resolvers = { showRepo: vi.fn(), showManagedWorktree: vi.fn() }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: update reads only these store members.
  return { store, controller: new RuntimeAutomationController(store as never, resolvers) }
}

describe('RuntimeAutomationController run-guard patch keys', () => {
  // A settings key missing from the controller's patch allowlist is dropped with a
  // successful-looking response, which is the same silent shape as the incident the run
  // guards replace. Zero matters on its own: it is how an armed cooldown is disarmed.
  it.each([
    [{ minMinutesSinceLastRun: 720, skipWhileRunActive: false }],
    [{ minMinutesSinceLastRun: 0 }],
    [{ skipWhileSessionOpen: true, skipWhileAgentOpen: false, keepSessionOpen: false }]
  ])('carries run-guard settings through to the store: %o', async (updates) => {
    const { store, controller: runtime } = controller()

    await runtime.update('auto-1', updates)

    expect(store.updateAutomation).toHaveBeenCalledWith('auto-1', updates, {
      resolvedRepo: undefined
    })
  })
})
