import { describe, expect, it } from 'vitest'
import type { AutomationRun } from './automation-run'
import { findReusableAutomationRun } from './automation-session-reuse'

function run(workspaceId: string): AutomationRun {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: reuse reads only these fields.
  return {
    id: 'previous',
    automationId: 'automation',
    workspaceId,
    status: 'completed',
    terminalPaneKey: 'pane',
    terminalPtyId: 'pty',
    createdAt: 1,
    startedAt: null,
    dispatchedAt: null
  } as AutomationRun
}

function find(
  runs: AutomationRun[],
  options: {
    status?: { state: string; agentType?: string }
    livePtyIds?: string[]
  } = {}
): string | null {
  const livePtyIds = new Set(options.livePtyIds ?? runs.map((entry) => entry.terminalPtyId))
  const statusesByPaneKey = new Map(
    runs.map((entry) => [
      entry.terminalPaneKey,
      options.status ?? { state: 'done', agentType: 'claude' }
    ])
  )
  const reuse = findReusableAutomationRun({
    automationId: 'auto-1',
    agentId: 'claude',
    worktreeId,
    target: { hostId: 'local', repoId: 'repo', path: 'C:/app' },
    currentRunId: 'current',
    runs: [run(savedWorkspaceId)],
    agentStatusForPane: () => ({ state: 'done', agentType: 'claude' }),
    liveSession: () => 'session'
  })
  return reuse.kind === 'reuse' ? reuse.session : reuse.kind === 'busy' ? 'busy' : null
}

describe('automation terminal reuse across drive-separator spellings', () => {
  it('reuses a run saved under the other spelling of the same worktree', () => {
    expect(reuse('repo::C:\\app', 'repo::C:/app')).toBe('session')
    expect(reuse('repo::C:/app', 'repo::C:\\app')).toBe('session')
  })

  it('falls back to an older run when the newer one no longer holds its PTY', () => {
    expect(
      find(
        [
          run({
            id: 'run-old',
            terminalPaneKey: 'tab-old:leaf-1',
            terminalPtyId: 'pty-old',
            createdAt: 1
          }),
          run({ id: 'run-new', createdAt: 2 })
        ],
        { livePtyIds: ['pty-old'] }
      )
    ).toBe('run-old')
  })

  it('orders panes by dispatch, not creation: a run created first may dispatch last', () => {
    // run-early waited in its precheck while run-late dispatched into the pane and finished.
    expect(
      find([
        run({ id: 'run-late', createdAt: 2, dispatchedAt: 3 }),
        run({ id: 'run-early', status: 'dispatched', createdAt: 1, dispatchedAt: 4 })
      ])
    ).toBe('busy')
    expect(
      find([
        run({ id: 'run-early', createdAt: 1, dispatchedAt: 4 }),
        run({ id: 'run-late', status: 'dispatch_failed', createdAt: 2, dispatchedAt: 3 })
      ])
    ).toBe('run-early')
  })

  it('reports busy, never a second session, while the newest run is still working in its pane', () => {
    expect(
      find([
        run({ id: 'run-done', createdAt: 1 }),
        run({ id: 'run-working', status: 'dispatched', createdAt: 2 })
      ])
    ).toBe('busy')
  })

  it('never picks an older record of a pane a newer run since used', () => {
    expect(
      find(
        [
          run({ id: 'run-done', createdAt: 1 }),
          run({
            id: 'run-relaunched',
            status: 'dispatch_failed',
            terminalPtyId: 'pty-2',
            createdAt: 2
          })
        ],
        { livePtyIds: ['pty-1'] }
      )
    ).toBeNull()
  })

  it('reuses a live pane whose newest run failed once its agent is idle again', () => {
    expect(find([run({ id: 'run-timed-out', status: 'dispatch_failed' })])).toBe('run-timed-out')
  })

  it('prefers an older idle pane over reporting a busy newer one', () => {
    expect(
      find(
        [
          run({ id: 'run-idle', terminalPaneKey: 'tab-old:leaf-1', terminalPtyId: 'pty-old' }),
          run({ id: 'run-busy', status: 'dispatched', createdAt: 2 })
        ],
        { livePtyIds: ['pty-old', 'pty-1'] }
      )
    ).toBe('run-idle')
  })

  it('does not reuse legacy runs without exact pane and PTY identity', () => {
    expect(find([run({ terminalPaneKey: null })])).toBeNull()
    expect(find([run({ terminalPtyId: null })])).toBeNull()
  })

  it.each([
    ['its agent mid-turn', { state: 'working', agentType: 'claude' }, 'busy'],
    ['its agent waiting for input', { state: 'waiting', agentType: 'claude' }, 'busy'],
    ['another agent', { state: 'done', agentType: 'codex' }, null]
  ])('does not reuse a pane holding %s', (_label, status, expected) => {
    expect(find([run({})], { status })).toBe(expected)
  })

  it('starts fresh when the busy pane no longer holds its run PTY', () => {
    expect(
      find([run({})], { status: { state: 'working', agentType: 'claude' }, livePtyIds: [] })
    ).toBeNull()
  })
})
