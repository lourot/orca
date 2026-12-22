import { createSidebarAgentRevealSelector } from './sidebar-agent-reveal-targets'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import {
  makeRepo,
  makeWorktree,
  makeTab,
  makeTabWithIds,
  makeWorkingEntryWithoutHistory,
  PANE_KEY,
  LEAF_ID
} from './sidebar-agent-test-fixtures'
import { revealSidebarAgents, sidebarHasHiddenAgents } from './sidebar-agent-reveal'
import { computeRenderedSidebarRows } from './worktree-list/listing/rendered-sidebar-worktree-order'
import {
  clearWorktreeAgentExpansionStateForTests,
  readWorktreeAgentExpansionState
} from './workspace-card/activity/worktree-card-agents-expansion-state'
import type { AgentStatusEntry } from '../../../../shared/agent-status/contracts/agent-status-types'

const initialState = useAppStore.getInitialState()

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(10_000)
  useAppStore.setState(initialState, true)
  useAppStore.setState({
    groupBy: 'repo',
    sortBy: 'manual',
    repos: [makeRepo()],
    worktreesByRepo: { 'repo-1': [{ ...makeWorktree(), hostId: 'local' }] },
    tabsByWorktree: { 'wt-1': [makeTab()] },
    agentStatusByPaneKey: acceptedAgentStatuses([
      [PANE_KEY, { ...makeWorkingEntryWithoutHistory(), connectionId: null }]
    ]),
    worktreeCardProperties: ['inline-agents'],
    agentActivityDisplayMode: 'compact',
    collapsedGroups: new Set(),
    projectGroups: [],
    folderWorkspaces: [],
    setCollapsedGroups: (collapsedGroups) => useAppStore.setState({ collapsedGroups })
  })
})

afterEach(() => {
  useAppStore.setState(initialState, true)
  clearWorktreeAgentExpansionStateForTests()
  vi.restoreAllMocks()
})

describe('sidebar agent reveal', () => {
  it.each<AgentStatusEntry['state']>(['working', 'waiting', 'blocked', 'done'])(
    'includes %s agents without depending on activity-filter membership',
    (state) => {
      useAppStore.setState({
        agentStatusByPaneKey: acceptedAgentStatuses([
          [PANE_KEY, { ...makeWorkingEntryWithoutHistory(), state, connectionId: null }]
        ])
      })
      const targets = createSidebarAgentRevealSelector()(useAppStore.getState())
      expect(targets.workspaces.map(({ worktree }) => worktree.id)).toEqual(['wt-1'])
    }
  )

  // fork: upstream dropped retained sleeping-agent rows, so the collapse-choice check uses a live agent.
  it('reveals agents and leaves unrelated collapse choices untouched', () => {
    useAppStore.setState({
      collapsedGroups: new Set(['project:repo:repo-1', 'project:repo:other', 'host:local'])
    })
    revealSidebarAgents()
    expect([...useAppStore.getState().collapsedGroups]).toEqual(['project:repo:other'])
    revealSidebarAgents()
    expect([...useAppStore.getState().collapsedGroups]).toEqual(['project:repo:other'])
  })

  it('does not expand a same-id workspace on the other host', () => {
    useAppStore.setState({
      worktreesByRepo: {
        'repo-1': [
          { ...makeWorktree(), hostId: 'local' },
          { ...makeWorktree(), hostId: 'ssh:remote' }
        ]
      },
      agentStatusByPaneKey: acceptedAgentStatuses([
        [PANE_KEY, { ...makeWorkingEntryWithoutHistory(), connectionId: 'remote' }]
      ])
    })
    const targets = createSidebarAgentRevealSelector()(useAppStore.getState())
    expect(targets.workspaces.map(({ worktree }) => worktree.hostId)).toEqual(['ssh:remote'])
    expect([...targets.collapsedKeysToRemove].sort()).toEqual([
      'host:ssh:remote',
      'project:repo:repo-1'
    ])
  })

  it('opens enclosing project groups for a folder workspace agent', () => {
    const folder = makeFolderWorkspace()
    useAppStore.setState({
      folderWorkspaces: [folder],
      tabsByWorktree: { 'folder:folder-1': [{ ...makeTab(), worktreeId: 'folder:folder-1' }] },
      projectGroups: [
        {
          id: 'group-1',
          name: 'Group',
          parentPath: '/work',
          parentGroupId: null,
          createdFrom: 'manual',
          tabOrder: 0,
          isCollapsed: false,
          color: null,
          createdAt: 1,
          updatedAt: 1
        }
      ],
      worktreesByRepo: {}
    })
    const targets = createSidebarAgentRevealSelector()(useAppStore.getState())
    expect([...targets.collapsedKeysToRemove].sort()).toEqual([
      'folder-lane:group-1',
      'host:local',
      'project-group:group-1',
      'repo:folder-workspace:group-1'
    ])
  })

  it('opens compact summaries and idle child groups and clears usefulness afterwards', () => {
    const root = { ...makeWorkingEntryWithoutHistory(), connectionId: null }
    const otherTab = makeTabWithIds('other-tab', 'wt-1')
    const otherKey = `${otherTab.id}:${LEAF_ID}`
    const childEntries = ['child-a', 'child-b'].map((id) => ({
      ...root,
      paneKey: `${id}:${LEAF_ID}`,
      worktreeId: 'wt-1',
      tabId: id,
      updatedAt: -100_000_000,
      stateStartedAt: -100_000_000,
      orchestration: { taskId: id, dispatchId: id, parentPaneKey: PANE_KEY }
    }))
    useAppStore.setState({
      tabsByWorktree: {
        'wt-1': [
          makeTab(),
          otherTab,
          ...childEntries.map((entry) => makeTabWithIds(entry.tabId, 'wt-1'))
        ]
      },
      agentStatusByPaneKey: acceptedAgentStatuses(
        [root, { ...root, paneKey: otherKey }, ...childEntries].map((entry) => [
          entry.paneKey,
          entry
        ])
      ),
      ptyIdsByTabId: {}
    })
    const state = useAppStore.getState()
    const targets = createSidebarAgentRevealSelector()(state)
    const rows = computeRenderedSidebarRows(state, new Map(), state.worktreesByRepo['repo-1'] ?? [])
    expect(sidebarHasHiddenAgents(state, targets, rows)).toBe(true)
    revealSidebarAgents()
    const expanded = readWorktreeAgentExpansionState('wt-1', undefined)
    expect(expanded.compactRootListExpanded).toBe(true)
    expect([...expanded.expandedLineageParents]).toEqual([PANE_KEY])
    expect([...expanded.expandedIdleChildGroups]).toEqual([PANE_KEY])
    expect(sidebarHasHiddenAgents(useAppStore.getState(), targets, rows)).toBe(false)
  })

  it('ignores archived agents and does not change filters when there are no eligible agents', () => {
    useAppStore.setState({
      worktreesByRepo: { 'repo-1': [{ ...makeWorktree(), isArchived: true }] },
      workspaceProjectQuery: 'keep this filter'
    })
    expect(createSidebarAgentRevealSelector()(useAppStore.getState()).workspaces).toEqual([])
    revealSidebarAgents()
    expect(useAppStore.getState().workspaceProjectQuery).toBe('keep this filter')
  })
})
