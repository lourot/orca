// Evidence ladder for "is an agent running here": a wrong `live` skips runs, a wrong `none` duplicates sessions.
import { describe, expect, it } from 'vitest'
import { getDefaultWorkspaceSession } from '../../shared/orca-profiles/constants'
import {
  readPtyAgentOpen,
  readWorkspaceAgentOpen,
  type OpenAgentProbeDeps
} from './workspace-open-agents'

type Pty = {
  identity?: string | null
  statusRow?: boolean
  presence?: 'live' | 'unverifiable' | 'exited' | null
  foreground?: string | null | undefined | Error
  shellForeground?: boolean
}

function deps(ptys: Record<string, Pty>): OpenAgentProbeDeps {
  return {
    livePtyIdsForWorktree: () => Object.keys(ptys),
    livePtyIdForPaneKey: () => null,
    agentIdentityOfPty: (ptyId) => ptys[ptyId].identity ?? null,
    paneKeysForPty: (ptyId) => [`pane-${ptyId}`],
    statusRowsForPane: (paneKey) => (ptys[paneKey.slice(5)].statusRow ? [{}] : []),
    hookAgentPresence: async (ptyId) => ptys[ptyId].presence ?? null,
    foregroundProcess: async (ptyId) => {
      const foreground = ptys[ptyId].foreground
      if (foreground instanceof Error) {
        throw foreground
      }
      return foreground
    },
    shellForeground: async (ptyId) => ptys[ptyId].shellForeground ?? false,
    sessionForWorktree: () => null
  }
}

describe('readPtyAgentOpen', () => {
  it.each<[string, Pty, 'live' | 'none' | 'unknown']>([
    ['hook says the agent process is alive', { identity: 'claude', presence: 'live' }, 'live'],
    [
      'hook says it exited',
      { identity: 'claude', presence: 'exited', foreground: 'claude' },
      'none'
    ],
    [
      'no hook verdict, agent in the foreground',
      { identity: 'codex', foreground: 'codex' },
      'live'
    ],
    [
      'no hook verdict, shell confirmed in the foreground',
      { identity: 'claude', foreground: 'zsh', shellForeground: true },
      'none'
    ],
    ['no hook verdict, nothing provable', { identity: 'claude', foreground: undefined }, 'unknown'],
    [
      'no hook verdict, foreground read throws',
      { statusRow: true, foreground: new Error('gone') },
      'unknown'
    ],
    ['hand-started agent with no recorded identity', { foreground: 'claude' }, 'live'],
    ['plain shell with no agent identity', { foreground: 'zsh' }, 'none'],
    ['editor process with no agent identity', { foreground: 'vim' }, 'none']
  ])('%s', async (_case, pty, expected) => {
    expect(await readPtyAgentOpen(deps({ p: pty }), 'p')).toBe(expected)
  })
})

describe('readWorkspaceAgentOpen', () => {
  it.each<[string, Record<string, Pty>, 'open' | 'none' | 'unknown']>([
    [
      'one live agent among shells',
      { a: { foreground: 'zsh' }, b: { foreground: 'claude' } },
      'open'
    ],
    ['only shells', { a: { foreground: 'zsh' } }, 'none'],
    [
      'an unprovable agent and no live one',
      { a: { identity: 'claude' }, b: { foreground: 'zsh' } },
      'unknown'
    ],
    ['no terminals', {}, 'none']
  ])('%s', async (_case, ptys, expected) => {
    expect(await readWorkspaceAgentOpen(deps(ptys), 'wt', null)).toBe(expected)
  })
})

describe('sleeping agents', () => {
  const slept = (connectionId: string | null) => ({
    paneKey: 'tab-1:leaf',
    tabId: 'tab-1',
    worktreeId: 'wt',
    agent: 'claude' as const,
    providerSession: { key: 'session_id' as const, id: 'p' },
    prompt: '',
    state: 'done' as const,
    capturedAt: 1,
    updatedAt: 1,
    origin: 'worktree-sleep' as const,
    connectionId
  })

  it.each([
    ['on the automation host', null, 'open'],
    ["on a same-id twin's host", 'ssh-other', 'none']
  ] as const)(
    'counts a slept agent %s (connection %s) as %s',
    async (_case, connectionId, expected) => {
      const probe = {
        ...deps({}),
        sessionForWorktree: () => ({
          ...getDefaultWorkspaceSession(),
          tabsByWorktree: {
            wt: [
              {
                id: 'tab-1',
                ptyId: null,
                worktreeId: 'wt',
                title: 'Claude',
                customTitle: null,
                color: null,
                sortOrder: 0,
                createdAt: 1
              }
            ]
          },
          sleepingAgentSessionsByPaneKey: { 'tab-1:leaf': slept(connectionId) }
        })
      }
      expect(await readWorkspaceAgentOpen(probe, 'wt', null)).toBe(expected)
    }
  )
})
