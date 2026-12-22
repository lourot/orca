// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerAutomationRunSidebarExpansion } from './automation-run-sidebar-expansion'
import { emitAutomationsChangedWindowEvent } from '@/components/automations/events/automations-changed-window-event'

const state = vi.hoisted(() => ({
  settings: { expandProjectOnAutomationStart: true },
  collapsed: true,
  activeWorktreeId: 'selected-workspace'
}))
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => state,
    subscribe: () => () => undefined
  }
}))
vi.mock('./automation-started-workspace-resolution', () => ({
  resolveStartedAutomationWorkspace: () => ({ kind: 'ready', worktree: {}, hostId: 'local' })
}))
vi.mock('@/lib/expand-sidebar-groups-for-workspace', () => ({
  expandSidebarGroupsForWorkspace: () => {
    state.collapsed = false
  }
}))

const start = {
  startedRun: {
    runId: 'run-1',
    workspaceId: 'started-workspace',
    owner: { selector: { kind: 'self' as const } }
  },
  startedRunAuthority: { kind: 'desktop' as const }
}
let stop: (() => void) | undefined
afterEach(() => {
  stop?.()
  state.collapsed = true
  state.settings.expandProjectOnAutomationStart = true
})

describe('automation run sidebar expansion', () => {
  it('expands once and preserves a later manual collapse and the selected workspace', () => {
    stop = registerAutomationRunSidebarExpansion()
    emitAutomationsChangedWindowEvent(start)
    expect(state.collapsed).toBe(false)
    state.collapsed = true
    emitAutomationsChangedWindowEvent(start)
    expect(state.collapsed).toBe(true)
    expect(state.activeWorktreeId).toBe('selected-workspace')
  })

  it('keeps projects collapsed when expansion is disabled or the event has no started run', () => {
    stop = registerAutomationRunSidebarExpansion()
    emitAutomationsChangedWindowEvent()
    expect(state.collapsed).toBe(true)
    state.settings.expandProjectOnAutomationStart = false
    emitAutomationsChangedWindowEvent(start)
    expect(state.collapsed).toBe(true)
    expect(state.activeWorktreeId).toBe('selected-workspace')
  })
})
