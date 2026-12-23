import { describe, expect, it } from 'vitest'
import type { AgentStatusIpcPayload } from '../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import { makePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { collectRuntimeWorktreePtyAgentSources } from './runtime-worktree-pty-agent-sources'

const RESUMED = makePaneKey('tab-resumed', '11111111-1111-4111-8111-111111111111')
const REPORTED = makePaneKey('tab-reported', '22222222-2222-4222-8222-222222222222')
const CLOSED = makePaneKey('tab-closed', '33333333-3333-4333-8333-333333333333')

function row(
  paneKey: string,
  overrides: Partial<AgentStatusIpcPayload> = {}
): AgentStatusIpcPayload {
  return {
    paneKey,
    tabId: paneKey.split(':')[0],
    worktreeId: 'wt-1',
    connectionId: null,
    receivedAt: 1_000,
    stateStartedAt: 1_000,
    state: 'done',
    prompt: '',
    agentType: 'codex',
    providerSession: { key: 'session_id', id: `session-${paneKey}` },
    ...overrides
  }
}

describe('collectRuntimeWorktreePtyAgentSources', () => {
  it('lists a launch identity as identity-only, only in its own live pane and never over a status', () => {
    const sources = collectRuntimeWorktreePtyAgentSources({
      hookSnapshots: [row(REPORTED, { state: 'working', prompt: 'real turn' })],
      launchIdentities: [row(RESUMED), row(REPORTED), row(CLOSED)],
      mirroredWorktreeIdByTabId: new Map(),
      connectedPtyEvidence: {
        tabIds: new Set(['tab-resumed', 'tab-reported', 'tab-closed']),
        // The closed pane's tab has another live terminal, but not this pane.
        paneKeys: new Set([RESUMED, REPORTED]),
        ptyIdByTerminalHandle: new Map([['term_resumed', 'pty-resumed']]),
        terminalHandleByPaneKey: new Map([[RESUMED, 'term_resumed']])
      }
    })

    expect(
      sources.map(
        ({ paneKey, state, prompt, identityOnly, terminalHandle, ptyId, hasLivePty }) => ({
          paneKey,
          state,
          prompt,
          identityOnly,
          terminalHandle,
          ptyId,
          hasLivePty
        })
      )
    ).toEqual([
      {
        paneKey: REPORTED,
        state: 'working',
        prompt: 'real turn',
        identityOnly: undefined,
        terminalHandle: undefined,
        ptyId: undefined,
        hasLivePty: true
      },
      {
        paneKey: RESUMED,
        state: 'done',
        prompt: '',
        identityOnly: true,
        terminalHandle: 'term_resumed',
        ptyId: 'pty-resumed',
        hasLivePty: true
      }
    ])
  })
})
