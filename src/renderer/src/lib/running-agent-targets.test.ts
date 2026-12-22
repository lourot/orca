import { describe, expect, it } from 'vitest'
import type { AppState } from '@/store/types'
import type {
  AgentStatusEntry,
  AgentStatusState
} from '../../../shared/agent-status/contracts/agent-status-types'
import type { TerminalTab } from '../../../shared/workspace-layout/terminal-tab-types'
import type { Tab } from '../../../shared/workspace-layout/tab-groups/tab-types'
import { makePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import { chatPaneKey as projectChatPaneKey } from '../../../shared/agent-session/view/structured-agent-session-projection'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import {
  deriveRunningAgentSendTargets,
  deriveStatuslessStructuredAgentSendTargets,
  resolveRunningAgentSendTarget,
  runningAgentMessageTarget,
  type RunningAgentTargetState
} from './agent-session/messaging/running-agent-targets'

const WORKTREE_ID = 'wt-1'
const OTHER_WORKTREE_ID = 'wt-2'
const TAB_ID = 'tab-1'
const OTHER_TAB_ID = 'tab-2'
const LEFT_LEAF_ID = '11111111-1111-4111-8111-111111111111'
const RIGHT_LEAF_ID = '22222222-2222-4222-8222-222222222222'
const OTHER_LEAF_ID = '33333333-3333-4333-8333-333333333333'
const NOW = 10_000

function tab(
  id: string,
  worktreeId = WORKTREE_ID,
  ptyId: string | null = 'fallback-pty'
): TerminalTab {
  return {
    id,
    worktreeId,
    ptyId,
    title: id,
    customTitle: null,
    color: null,
    sortOrder: 0,
    createdAt: 1
  }
}

function entry(
  paneKey: string,
  state: AgentStatusState = 'done',
  updatedAt = NOW
): AgentStatusEntry {
  return {
    paneKey,
    state,
    prompt: 'previous prompt',
    updatedAt,
    stateStartedAt: updatedAt,
    agentType: 'codex',
    stateHistory: []
  }
}

function state(
  overrides: Partial<
    Pick<
      AppState,
      | 'tabsByWorktree'
      | 'unifiedTabsByWorktree'
      | 'terminalLayoutsByTabId'
      | 'ptyIdsByTabId'
      | 'runtimePaneTitlesByTabId'
    >
  > & { agentStatusByPaneKey?: Record<string, AgentStatusEntry> } = {}
): RunningAgentTargetState {
  const { agentStatusByPaneKey = {}, ...rest } = overrides
  const terminalLayoutsByTabId = rest.terminalLayoutsByTabId ?? {}
  return {
    tabsByWorktree: {
      [WORKTREE_ID]: [tab(TAB_ID)],
      [OTHER_WORKTREE_ID]: [tab(OTHER_TAB_ID, OTHER_WORKTREE_ID)]
    },
    unifiedTabsByWorktree: {},
    terminalLayoutsByTabId,
    ptyIdsByTabId: deriveLivePtyIdsByTabId(terminalLayoutsByTabId),
    runtimePaneTitlesByTabId: {},
    ...rest,
    agentStatusByPaneKey: acceptedAgentStatuses(Object.entries(agentStatusByPaneKey))
  }
}

function deriveLivePtyIdsByTabId(
  terminalLayoutsByTabId: AppState['terminalLayoutsByTabId']
): AppState['ptyIdsByTabId'] {
  return Object.fromEntries(
    Object.entries(terminalLayoutsByTabId).map(([tabId, layout]) => [
      tabId,
      Object.values(layout?.ptyIdsByLeafId ?? {})
    ])
  )
}

describe('running agent send targets', () => {
  it('marks fresh done agents with a leaf PTY as eligible', () => {
    const paneKey = makePaneKey(TAB_ID, LEFT_LEAF_ID)
    const targets = deriveRunningAgentSendTargets(
      state({
        agentStatusByPaneKey: { [paneKey]: entry(paneKey, 'done') },
        terminalLayoutsByTabId: {
          [TAB_ID]: {
            root: { type: 'leaf', leafId: LEFT_LEAF_ID },
            activeLeafId: LEFT_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: { [LEFT_LEAF_ID]: 'pty-left' }
          }
        }
      }),
      WORKTREE_ID
    )

    expect(targets).toMatchObject([{ paneKey, ptyId: 'pty-left', status: 'eligible' }])
    expect(targets[0]).not.toHaveProperty('disabledReason')
  })

  it('allows working agents and disables permission states when the pane has a leaf PTY', () => {
    const workingPaneKey = makePaneKey(TAB_ID, LEFT_LEAF_ID)
    const waitingPaneKey = makePaneKey(TAB_ID, RIGHT_LEAF_ID)
    const blockedPaneKey = makePaneKey(OTHER_TAB_ID, OTHER_LEAF_ID)
    const targets = deriveRunningAgentSendTargets(
      state({
        agentStatusByPaneKey: {
          [workingPaneKey]: entry(workingPaneKey, 'working'),
          [waitingPaneKey]: entry(waitingPaneKey, 'waiting'),
          [blockedPaneKey]: entry(blockedPaneKey, 'blocked')
        },
        tabsByWorktree: {
          [WORKTREE_ID]: [tab(TAB_ID), tab(OTHER_TAB_ID, WORKTREE_ID)]
        },
        terminalLayoutsByTabId: {
          [TAB_ID]: {
            root: {
              type: 'split',
              direction: 'vertical',
              first: { type: 'leaf', leafId: LEFT_LEAF_ID },
              second: { type: 'leaf', leafId: RIGHT_LEAF_ID }
            },
            activeLeafId: LEFT_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: {
              [LEFT_LEAF_ID]: 'pty-left',
              [RIGHT_LEAF_ID]: 'pty-right'
            }
          },
          [OTHER_TAB_ID]: {
            root: { type: 'leaf', leafId: OTHER_LEAF_ID },
            activeLeafId: OTHER_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: { [OTHER_LEAF_ID]: 'pty-other' }
          }
        }
      }),
      WORKTREE_ID
    )

    expect(resolveRunningAgentSendTarget(state(), WORKTREE_ID, 'missing')).toBeNull()
    expect(targets.find((target) => target.paneKey === workingPaneKey)).toMatchObject({
      status: 'eligible',
      ptyId: 'pty-left'
    })
    expect(targets.find((target) => target.paneKey === waitingPaneKey)).toMatchObject({
      status: 'disabled',
      disabledReason: 'Agent needs permission',
      ptyId: 'pty-right'
    })
    expect(targets.find((target) => target.paneKey === blockedPaneKey)).toMatchObject({
      status: 'disabled',
      disabledReason: 'Agent needs permission',
      ptyId: 'pty-other'
    })
  })

  it('disables a status-backed working row when the live pane title needs permission', () => {
    const paneKey = makePaneKey(TAB_ID, LEFT_LEAF_ID)
    const targets = deriveRunningAgentSendTargets(
      state({
        agentStatusByPaneKey: { [paneKey]: entry(paneKey, 'working') },
        tabsByWorktree: { [WORKTREE_ID]: [tab(TAB_ID, WORKTREE_ID, 'pty-left')] },
        terminalLayoutsByTabId: {
          [TAB_ID]: {
            root: { type: 'leaf', leafId: LEFT_LEAF_ID },
            activeLeafId: LEFT_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: { [LEFT_LEAF_ID]: 'pty-left' }
          }
        },
        runtimePaneTitlesByTabId: { [TAB_ID]: { 1: 'Codex - action required' } }
      }),
      WORKTREE_ID
    )

    expect(targets).toMatchObject([
      {
        paneKey,
        status: 'disabled',
        disabledReason: 'Agent needs permission',
        ptyId: 'pty-left'
      }
    ])
  })

  it('keeps an old waiting row disabled, as its unanswered prompt sends no further hooks', () => {
    const stalePaneKey = makePaneKey(TAB_ID, RIGHT_LEAF_ID)
    const target = resolveRunningAgentSendTarget(
      state({
        agentStatusByPaneKey: {
          [stalePaneKey]: entry(stalePaneKey, 'waiting', NOW - 31 * 60 * 1000)
        },
        terminalLayoutsByTabId: {
          [TAB_ID]: {
            root: { type: 'leaf', leafId: RIGHT_LEAF_ID },
            activeLeafId: RIGHT_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: { [RIGHT_LEAF_ID]: 'pty-right' }
          }
        }
      }),
      WORKTREE_ID,
      stalePaneKey
    )

    expect(target).toMatchObject({
      paneKey: stalePaneKey,
      ptyId: 'pty-right',
      status: 'disabled',
      // fork: upstream no longer ages rows out; an unanswered prompt is what disables it.
      disabledReason: 'Agent needs permission'
    })
  })

  it.each(
    (['codex', 'claude'] as const).flatMap((agentType) =>
      (['done', 'working'] as const).flatMap((agentState) =>
        [29, 31, 24 * 60].flatMap((ageMinutes) =>
          ['', 'project-name', agentType].map((title) => ({
            agentType,
            agentState,
            ageMinutes,
            title
          }))
        )
      )
    )
  )(
    'keeps $agentType $agentState selectable after $ageMinutes minutes with title "$title"',
    ({ agentType, agentState, ageMinutes, title }) => {
      const stalePaneKey = makePaneKey(TAB_ID, RIGHT_LEAF_ID)
      const target = resolveRunningAgentSendTarget(
        state({
          agentStatusByPaneKey: {
            [stalePaneKey]: {
              ...entry(stalePaneKey, agentState, NOW - ageMinutes * 60 * 1000),
              agentType
            }
          },
          tabsByWorktree: { [WORKTREE_ID]: [{ ...tab(TAB_ID), title }] },
          terminalLayoutsByTabId: {
            [TAB_ID]: {
              root: { type: 'leaf', leafId: RIGHT_LEAF_ID },
              activeLeafId: RIGHT_LEAF_ID,
              expandedLeafId: null,
              ptyIdsByLeafId: { [RIGHT_LEAF_ID]: 'pty-right' }
            }
          }
        }),
        WORKTREE_ID,
        stalePaneKey
      )

      expect(target).toMatchObject({
        paneKey: stalePaneKey,
        ptyId: 'pty-right',
        status: 'eligible'
      })
      expect(target).not.toHaveProperty('disabledReason')
    }
  )

  it('promotes stale agent status rows when a live pane title proves the agent is sendable', () => {
    const stalePaneKey = makePaneKey(TAB_ID, RIGHT_LEAF_ID)
    const target = resolveRunningAgentSendTarget(
      state({
        agentStatusByPaneKey: {
          [stalePaneKey]: entry(stalePaneKey, 'done', NOW - 31 * 60 * 1000)
        },
        terminalLayoutsByTabId: {
          [TAB_ID]: {
            root: { type: 'leaf', leafId: RIGHT_LEAF_ID },
            activeLeafId: RIGHT_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: { [RIGHT_LEAF_ID]: 'pty-right' }
          }
        },
        runtimePaneTitlesByTabId: { [TAB_ID]: { 1: 'Codex ready' } }
      }),
      WORKTREE_ID,
      stalePaneKey
    )

    expect(target).toMatchObject({
      paneKey: stalePaneKey,
      ptyId: 'pty-right',
      status: 'eligible'
    })
    expect(target).not.toHaveProperty('disabledReason')
  })

  it('no longer disables an unconfirmed restored row of a live pane', () => {
    const paneKey = makePaneKey(TAB_ID, RIGHT_LEAF_ID)
    const target = resolveRunningAgentSendTarget(
      state({
        agentStatusByPaneKey: {
          [paneKey]: { ...entry(paneKey, 'working'), restoredUnconfirmed: true }
        },
        terminalLayoutsByTabId: {
          [TAB_ID]: {
            root: { type: 'leaf', leafId: RIGHT_LEAF_ID },
            activeLeafId: RIGHT_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: { [RIGHT_LEAF_ID]: 'pty-right' }
          }
        },
        runtimePaneTitlesByTabId: { [TAB_ID]: { 1: 'Codex ready' } }
      }),
      WORKTREE_ID,
      paneKey
    )

    expect(target).toMatchObject({
      paneKey,
      ptyId: 'pty-right',
      // fork: upstream dropped the restored-unconfirmed gate; the host's process check guards the send.
      status: 'eligible'
    })
  })

  it('treats a missing tab title as absent live title evidence', () => {
    const paneKey = makePaneKey(TAB_ID, RIGHT_LEAF_ID)
    const target = resolveRunningAgentSendTarget(
      state({
        agentStatusByPaneKey: {
          [paneKey]: entry(paneKey, 'done')
        },
        tabsByWorktree: {
          [WORKTREE_ID]: [{ ...tab(TAB_ID), title: undefined } as unknown as TerminalTab]
        },
        terminalLayoutsByTabId: {
          [TAB_ID]: {
            root: { type: 'leaf', leafId: RIGHT_LEAF_ID },
            activeLeafId: RIGHT_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: { [RIGHT_LEAF_ID]: 'pty-right' }
          }
        }
      }),
      WORKTREE_ID,
      paneKey
    )

    expect(target).toMatchObject({
      paneKey,
      ptyId: 'pty-right',
      status: 'eligible'
    })
  })

  it('keeps stale agent status rows disabled when the live pane title needs permission', () => {
    const stalePaneKey = makePaneKey(TAB_ID, RIGHT_LEAF_ID)
    const target = resolveRunningAgentSendTarget(
      state({
        agentStatusByPaneKey: {
          [stalePaneKey]: entry(stalePaneKey, 'waiting', NOW - 31 * 60 * 1000)
        },
        terminalLayoutsByTabId: {
          [TAB_ID]: {
            root: { type: 'leaf', leafId: RIGHT_LEAF_ID },
            activeLeafId: RIGHT_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: { [RIGHT_LEAF_ID]: 'pty-right' }
          }
        },
        runtimePaneTitlesByTabId: { [TAB_ID]: { 1: 'Codex - action required' } }
      }),
      WORKTREE_ID,
      stalePaneKey
    )

    expect(target).toMatchObject({
      paneKey: stalePaneKey,
      ptyId: 'pty-right',
      status: 'disabled',
      disabledReason: 'Agent needs permission'
    })
  })

  it('requires the clicked pane leaf PTY and ignores tab-level fallback PTYs', () => {
    const paneKey = makePaneKey(TAB_ID, RIGHT_LEAF_ID)
    const target = resolveRunningAgentSendTarget(
      state({
        agentStatusByPaneKey: { [paneKey]: entry(paneKey, 'blocked') },
        terminalLayoutsByTabId: {
          [TAB_ID]: {
            root: {
              type: 'split',
              direction: 'horizontal',
              first: { type: 'leaf', leafId: LEFT_LEAF_ID },
              second: { type: 'leaf', leafId: RIGHT_LEAF_ID }
            },
            activeLeafId: LEFT_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: { [LEFT_LEAF_ID]: 'pty-left' }
          }
        },
        runtimePaneTitlesByTabId: { [TAB_ID]: { 2: 'Codex - action required' } }
      }),
      WORKTREE_ID,
      paneKey
    )

    expect(target).toMatchObject({
      paneKey,
      ptyId: null,
      status: 'disabled',
      disabledReason: 'Terminal is no longer available'
    })
  })

  it('disables a stale layout PTY after the live PTY map has been cleared', () => {
    const paneKey = makePaneKey(TAB_ID, LEFT_LEAF_ID)
    const target = resolveRunningAgentSendTarget(
      state({
        agentStatusByPaneKey: { [paneKey]: entry(paneKey, 'done') },
        terminalLayoutsByTabId: {
          [TAB_ID]: {
            root: { type: 'leaf', leafId: LEFT_LEAF_ID },
            activeLeafId: LEFT_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: { [LEFT_LEAF_ID]: 'pty-left' }
          }
        },
        ptyIdsByTabId: { [TAB_ID]: [] }
      }),
      WORKTREE_ID,
      paneKey
    )

    expect(target).toMatchObject({
      paneKey,
      ptyId: null,
      status: 'disabled',
      disabledReason: 'Terminal is no longer available'
    })
  })

  it('keeps other-workspace and remote PTY targets scoped correctly', () => {
    const localPaneKey = makePaneKey(TAB_ID, LEFT_LEAF_ID)
    const remotePaneKey = makePaneKey(OTHER_TAB_ID, OTHER_LEAF_ID)
    const base = state({
      agentStatusByPaneKey: {
        [localPaneKey]: entry(localPaneKey, 'waiting'),
        [remotePaneKey]: entry(remotePaneKey, 'waiting')
      },
      terminalLayoutsByTabId: {
        [TAB_ID]: {
          root: { type: 'leaf', leafId: LEFT_LEAF_ID },
          activeLeafId: LEFT_LEAF_ID,
          expandedLeafId: null,
          ptyIdsByLeafId: { [LEFT_LEAF_ID]: 'pty-local' }
        },
        [OTHER_TAB_ID]: {
          root: { type: 'leaf', leafId: OTHER_LEAF_ID },
          activeLeafId: OTHER_LEAF_ID,
          expandedLeafId: null,
          ptyIdsByLeafId: { [OTHER_LEAF_ID]: 'remote:env@@terminal-1' }
        }
      }
    })

    expect(deriveRunningAgentSendTargets(base, WORKTREE_ID)).toHaveLength(1)
    expect(resolveRunningAgentSendTarget(base, OTHER_WORKTREE_ID, remotePaneKey)).toMatchObject({
      status: 'disabled',
      disabledReason: 'Agent needs permission',
      ptyId: 'remote:env@@terminal-1'
    })
  })

  it('skips retained-only, malformed, and legacy numeric pane keys', () => {
    const missingTabPaneKey = makePaneKey('missing-tab', LEFT_LEAF_ID)
    const validPaneKey = makePaneKey(TAB_ID, RIGHT_LEAF_ID)
    const targets = deriveRunningAgentSendTargets(
      state({
        agentStatusByPaneKey: {
          [missingTabPaneKey]: entry(missingTabPaneKey, 'done'),
          'tab-1:1': entry('tab-1:1', 'done'),
          'not-a-pane-key': entry('not-a-pane-key', 'done'),
          [validPaneKey]: entry(validPaneKey, 'done')
        },
        terminalLayoutsByTabId: {
          [TAB_ID]: {
            root: { type: 'leaf', leafId: RIGHT_LEAF_ID },
            activeLeafId: RIGHT_LEAF_ID,
            expandedLeafId: null,
            ptyIdsByLeafId: { [RIGHT_LEAF_ID]: 'pty-right' }
          }
        }
      }),
      WORKTREE_ID
    )

    expect(targets.map((target) => target.paneKey)).toEqual([validPaneKey])
  })

  describe('structured chat sessions', () => {
    const CHAT_TAB_ID = 'structured-agent-session-claude_1'
    const SESSION_ID = 'claude_1'
    const chatPaneKey = projectChatPaneKey(SESSION_ID)

    function workspaceTab(overrides: Partial<Tab>): Tab {
      return {
        id: CHAT_TAB_ID,
        entityId: SESSION_ID,
        groupId: 'group-1',
        worktreeId: WORKTREE_ID,
        contentType: 'agent-session',
        agentSessionAgent: 'claude',
        label: 'Claude Chat',
        customLabel: null,
        color: null,
        sortOrder: 0,
        createdAt: 1,
        ...overrides
      }
    }

    it('lists a chat with a status entry, addressed by session', () => {
      const chatEntry = entry(chatPaneKey, 'done')
      const targets = deriveRunningAgentSendTargets(
        state({
          agentStatusByPaneKey: { [chatPaneKey]: chatEntry },
          unifiedTabsByWorktree: { [WORKTREE_ID]: [workspaceTab({})] }
        }),
        WORKTREE_ID
      )

      expect(targets).toEqual([
        {
          kind: 'structured-session',
          paneKey: chatPaneKey,
          tabId: CHAT_TAB_ID,
          sessionId: SESSION_ID,
          agentType: 'claude',
          title: 'Claude Chat',
          entry: chatEntry,
          status: 'eligible'
        }
      ])
      expect(runningAgentMessageTarget(targets[0])).toEqual({
        kind: 'structured-session',
        sessionId: SESSION_ID
      })
    })

    it('lists a chat before its first turn only as a status-less target, which has no sidebar row', () => {
      const chatState = state({ unifiedTabsByWorktree: { [WORKTREE_ID]: [workspaceTab({})] } })

      expect(deriveRunningAgentSendTargets(chatState, WORKTREE_ID)).toEqual([])
      expect(deriveStatuslessStructuredAgentSendTargets(chatState, WORKTREE_ID)).toEqual([
        {
          kind: 'structured-session',
          paneKey: chatPaneKey,
          tabId: CHAT_TAB_ID,
          sessionId: SESSION_ID,
          agentType: 'claude',
          title: 'Claude Chat',
          entry: null,
          status: 'eligible'
        }
      ])
    })

    it('disables a chat whose agent is waiting on an approval', () => {
      const targets = deriveRunningAgentSendTargets(
        state({
          agentStatusByPaneKey: { [chatPaneKey]: entry(chatPaneKey, 'blocked') },
          unifiedTabsByWorktree: { [WORKTREE_ID]: [workspaceTab({})] }
        }),
        WORKTREE_ID
      )

      expect(targets).toMatchObject([
        { paneKey: chatPaneKey, status: 'disabled', disabledReason: 'Agent needs permission' }
      ])
    })

    it('skips other workspace tabs and chats in other worktrees', () => {
      const targets = deriveStatuslessStructuredAgentSendTargets(
        state({
          unifiedTabsByWorktree: {
            [WORKTREE_ID]: [
              workspaceTab({ id: TAB_ID, entityId: TAB_ID, contentType: 'terminal' }),
              workspaceTab({ id: 'notes.md', entityId: 'notes.md', contentType: 'editor' })
            ],
            [OTHER_WORKTREE_ID]: [workspaceTab({ worktreeId: OTHER_WORKTREE_ID })]
          }
        }),
        WORKTREE_ID
      )

      expect(targets).toEqual([])
    })
  })
})
