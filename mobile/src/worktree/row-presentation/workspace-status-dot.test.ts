import { describe, expect, it } from 'vitest'
import { DEFAULT_WORKSPACE_STATUSES } from '../../../../src/shared/workspace/status/workspace-status-defaults'
import { workspaceStatusDot } from './workspace-status-dot'

const idle = { liveTerminalCount: 0, hasAttachedPty: false }

describe('workspace status in the mobile list', () => {
  it('uses the sidebar palette even when the board supplies its default colors', () => {
    const rows = ['todo', 'in-progress', 'in-review', 'completed'].map((workspaceStatus) =>
      workspaceStatusDot(
        { ...idle, workspaceStatus, hasHostSidebarActivity: true },
        DEFAULT_WORKSPACE_STATUSES
      )
    )
    expect(rows.map((row) => row.color)).toEqual(['rose', 'conductor-progress', 'sky', 'emerald'])
    expect(rows.every((row) => row.filled)).toBe(true)
  })
  it('dims idle progress, keeps a hollow Todo and respects explicit host inactivity', () => {
    const ended = { ...idle, liveTerminalCount: 1, hasHostSidebarActivity: false }
    expect(workspaceStatusDot({ ...ended, workspaceStatus: 'todo' }, [])).toMatchObject({
      color: 'rose',
      filled: false
    })
    expect(workspaceStatusDot({ ...ended, workspaceStatus: 'removed' }, [])).toMatchObject({
      color: 'neutral',
      filled: false
    })
  })
  it('preserves a custom color on an idle row and uses the first status for a missing ID', () => {
    const catalog = [{ id: 'todo', label: 'Next', color: 'violet' }]
    expect(workspaceStatusDot(idle, catalog)).toEqual({
      color: 'violet',
      label: 'Next',
      filled: false
    })
    expect(
      workspaceStatusDot({ ...idle, hasAttachedPty: true, workspaceStatus: 'todo' }, catalog)
    ).toMatchObject({ filled: true, color: 'violet' })
  })
})
