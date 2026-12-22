import { describe, expect, it, vi } from 'vitest'
import type { OrcaRuntimeService } from './orca-runtime'
import type { ObservedAgentStatusPaneIdentity } from '../ipc/agent-hooks/agent-status-ipc-boundary'
import type { RuntimeTerminalSummary } from '../../shared/terminal/runtime/runtime-terminal-contracts'
import {
  LEAF_ID,
  PROVIDER_SESSION,
  PTY_ID,
  TAB_ID,
  WORKTREE_ID,
  createRuntimeWithHookRows,
  hookRow
} from './hook-agent-status-runtime.test-fixture'
import { selectPaneProviderSession } from './terminal/query/terminal-summary-provider-session'

vi.mock('electron', () => ({
  BrowserWindow: { fromId: vi.fn(() => null) },
  webContents: { fromId: vi.fn(() => null) },
  ipcMain: { on: vi.fn(), removeListener: vi.fn() },
  app: { getPath: vi.fn(() => '/tmp') }
}))

const CLAUDE_SESSION = { ...PROVIDER_SESSION, cwd: '/repo/app/packages/api', effort: 'high' }

async function listedTerminal(runtime: OrcaRuntimeService): Promise<RuntimeTerminalSummary> {
  const [terminal] = (await runtime.listTerminals()).terminals
  if (!terminal) {
    throw new Error('expected a listed terminal')
  }
  return terminal
}

/** Both reads a messaging script would use: `terminal list` and `terminal show`. */
async function reportedProviderSessions(runtime: OrcaRuntimeService): Promise<unknown[]> {
  const listed = await listedTerminal(runtime)
  const shown = await runtime.showTerminal(listed.handle)
  return [listed.providerSession, shown.providerSession]
}

describe('terminal summary providerSession', () => {
  it('reports a running claude pane conversation on list and show', async () => {
    const runtime = await createRuntimeWithHookRows([hookRow({ providerSession: CLAUDE_SESSION })])

    const expected = {
      agent: 'claude',
      key: 'session_id',
      id: 'ac1f6b90-2f77-4f0e-9c5e-1d2f6a4b8c31',
      cwd: '/repo/app/packages/api',
      transcriptPath: '/transcripts/ac1f6b90.jsonl'
    }
    expect(await reportedProviderSessions(runtime)).toEqual([expected, expected])
  })

  it('reports the conversation through a renderer-graph pane leaf', async () => {
    const runtime = await createRuntimeWithHookRows([hookRow()])
    runtime.attachWindow(1)
    runtime.syncWindowGraph(1, {
      tabs: [
        { tabId: TAB_ID, worktreeId: WORKTREE_ID, activeLeafId: LEAF_ID, layout: null, title: '' }
      ],
      leaves: [
        {
          tabId: TAB_ID,
          worktreeId: WORKTREE_ID,
          leafId: LEAF_ID,
          paneRuntimeId: 1,
          ptyId: PTY_ID,
          paneTitle: null
        }
      ]
    })

    const expected = expect.objectContaining({ agent: 'claude', id: PROVIDER_SESSION.id })
    expect(await reportedProviderSessions(runtime)).toEqual([expected, expected])
  })

  it('reports an idle claude pane whose hook row is long stale', async () => {
    const stale = 1
    const runtime = await createRuntimeWithHookRows([
      hookRow({ state: 'done', receivedAt: stale, stateStartedAt: stale })
    ])

    expect((await listedTerminal(runtime)).providerSession).toMatchObject({
      agent: 'claude',
      id: 'ac1f6b90-2f77-4f0e-9c5e-1d2f6a4b8c31'
    })
  })

  it('reports an opencode pane conversation', async () => {
    const runtime = await createRuntimeWithHookRows([
      hookRow({
        agentType: 'opencode',
        state: 'working',
        toolName: undefined,
        interactivePrompt: undefined,
        providerSession: { key: 'session_id', id: 'ses_4f2a9c' }
      })
    ])

    const expected = { agent: 'opencode', key: 'session_id', id: 'ses_4f2a9c' }
    expect(await reportedProviderSessions(runtime)).toEqual([expected, expected])
  })

  it('omits a conversation reported by a different agent than the pane runs', async () => {
    const runtime = await createRuntimeWithHookRows([
      hookRow({ agentType: 'codex', state: 'done', toolName: undefined })
    ])

    expect((await listedTerminal(runtime)).agentIdentity).toBe('claude')
    expect(await reportedProviderSessions(runtime)).toEqual([undefined, undefined])
  })

  it('omits a conversation whose newest row was hydrated across a restart', async () => {
    const runtime = await createRuntimeWithHookRows([hookRow({ restoredUnconfirmed: true })])

    expect(await reportedProviderSessions(runtime)).toEqual([undefined, undefined])
  })

  it('omits a conversation relayed from another host', async () => {
    const runtime = await createRuntimeWithHookRows([hookRow({ connectionId: 'ssh-conn-1' })])

    expect(await reportedProviderSessions(runtime)).toEqual([undefined, undefined])
  })

  // An exited pane leaves the list, so its summary-level guard is checked on the selector.
  it('omits the conversation of a disconnected or exited pane summary', async () => {
    const runtime = await createRuntimeWithHookRows([hookRow()])
    const listed = await listedTerminal(runtime)
    const select = (summary: RuntimeTerminalSummary) =>
      selectPaneProviderSession({
        summary,
        rows: [hookRow()],
        observed: { kind: 'unobserved' },
        currentProcessIncarnation: () => null
      })

    expect(select(listed)).toMatchObject({ id: PROVIDER_SESSION.id })
    expect(select({ ...listed, connected: false })).toBeNull()
    expect(select({ ...listed, exitCause: { kind: 'exited', exitCode: 0 } })).toBeNull()
  })

  it('omits a conversation observed on an earlier process incarnation of the pane', async () => {
    let observed: ObservedAgentStatusPaneIdentity = { kind: 'unobserved' }
    const runtime = await createRuntimeWithHookRows([hookRow()], undefined, {
      readObservedAgentStatusPaneIdentity: () => observed
    })
    const { handle } = await listedTerminal(runtime)
    const observedOn = (processIncarnation: string): ObservedAgentStatusPaneIdentity => ({
      kind: 'observed',
      terminalHandle: handle,
      processIncarnation,
      dispatchId: null
    })

    observed = observedOn(runtime.getTerminalProcessIncarnation(handle) ?? 'unbound')
    expect(await reportedProviderSessions(runtime)).toEqual([
      expect.objectContaining({ id: PROVIDER_SESSION.id }),
      expect.objectContaining({ id: PROVIDER_SESSION.id })
    ])

    observed = observedOn(`${PTY_ID}:an-earlier-incarnation`)
    expect(await reportedProviderSessions(runtime)).toEqual([undefined, undefined])
  })
})
