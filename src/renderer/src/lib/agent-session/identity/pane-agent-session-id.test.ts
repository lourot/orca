import { describe, expect, it } from 'vitest'
import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import type { SleepingAgentSessionRecord } from '../../../../../shared/agent-session/lifecycle/agent-session-resume'
import {
  resolvePaneAgentProviderSession,
  type PaneAgentSessionIdState
} from './pane-agent-session-id'

const PANE = 'tab-1:11111111-1111-4111-8111-111111111111'
const RESUMED = { key: 'session_id' as const, id: 'c0dec0de-0000-4000-8000-000000000001' }

/** What a resume leaves before the agent's first report: its identity record, no status row. */
const resumeIdentity: SleepingAgentSessionRecord = {
  paneKey: PANE,
  worktreeId: 'wt-1',
  agent: 'codex',
  providerSession: RESUMED,
  prompt: '',
  state: 'working',
  capturedAt: 1,
  updatedAt: 1,
  origin: 'live'
}

function state(overrides: Partial<PaneAgentSessionIdState> = {}): PaneAgentSessionIdState {
  return {
    agentStatusByPaneKey: new Map(),
    sleepingAgentSessionsByPaneKey: { [PANE]: resumeIdentity },
    paneForegroundAgentByPaneKey: {},
    ...overrides
  }
}

describe('resolvePaneAgentProviderSession', () => {
  it('pairs the session with the agent of the one source it reads, while the agent runs', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the fields the selector reads.
    const claudeRow = {
      agentType: 'claude',
      providerSession: { key: 'session_id', id: 'claude-session' }
    } as AgentStatusEntry
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the fields the selector reads.
    const unconfirmedRow = { ...claudeRow, restoredUnconfirmed: true } as AgentStatusEntry

    expect({
      beforeFirstReport: resolvePaneAgentProviderSession(state(), PANE),
      reportedRowWins: resolvePaneAgentProviderSession(
        state({ agentStatusByPaneKey: new Map([[PANE, claudeRow]]) }),
        PANE
      ),
      unconfirmedRowDefers: resolvePaneAgentProviderSession(
        state({ agentStatusByPaneKey: new Map([[PANE, unconfirmedRow]]) }),
        PANE
      ),
      shellBack: resolvePaneAgentProviderSession(
        state({ paneForegroundAgentByPaneKey: { [PANE]: { agent: null, shellForeground: true } } }),
        PANE
      )
    }).toEqual({
      beforeFirstReport: { agent: 'codex', providerSession: RESUMED },
      reportedRowWins: {
        agent: 'claude',
        providerSession: { key: 'session_id', id: 'claude-session' }
      },
      unconfirmedRowDefers: { agent: 'codex', providerSession: RESUMED },
      shellBack: null
    })
  })
})
