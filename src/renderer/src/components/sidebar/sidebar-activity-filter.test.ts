import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import {
  makeRepo,
  makeWorktree,
  makeTab,
  makeWorkingEntryWithoutHistory,
  PANE_KEY
} from './sidebar-agent-test-fixtures'
import {
  selectSidebarActivityWorkspaceKeys,
  createSidebarActivityFilterSelector,
  revealWorktreeInActivityFilter
} from './sidebar-activity-filter'
import { buildVisibleWorktreeOptionsFromState } from './worktree-list/listing/visible-worktree-options-from-state'
import { computeVisibleWorktrees } from './worktree-list/listing/compute-visible-worktrees'
import { getWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import type { AgentStatusEntry } from '../../../../shared/agent-status/contracts/agent-status-types'

const initialState = useAppStore.getInitialState()
const now = 10_000

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(now)
  useAppStore.setState(initialState, true)
  const worktree = { ...makeWorktree(), hostId: 'local' as const }
  useAppStore.setState({
    workspaceActivityOnly: true,
    repos: [makeRepo()],
    worktreesByRepo: { 'repo-1': [worktree] },
    tabsByWorktree: { [worktree.id]: [makeTab()] },
    activeWorktreeId: null,
    activeWorkspaceKey: null,
    agentStatusByPaneKey: acceptedAgentStatuses([
      [
        PANE_KEY,
        {
          ...makeWorkingEntryWithoutHistory(),
          updatedAt: now,
          stateStartedAt: now,
          connectionId: null
        }
      ]
    ])
  })
})

afterEach(() => {
  useAppStore.setState(initialState, true)
  vi.restoreAllMocks()
})

describe('sidebar activity filtering', () => {
  it.each<{
    state: AgentStatusEntry['state']
    acknowledged: boolean
    matches: boolean
    workingMode?: 'monitoring'
  }>([
    { state: 'working', acknowledged: true, matches: true },
    { state: 'working', acknowledged: true, matches: true, workingMode: 'monitoring' },
    { state: 'waiting', acknowledged: true, matches: true },
    { state: 'blocked', acknowledged: true, matches: true },
    { state: 'done', acknowledged: false, matches: true },
    { state: 'done', acknowledged: true, matches: false }
  ])(
    'includes $state with acknowledged=$acknowledged and monitoring=$workingMode: $matches',
    ({ state, acknowledged, matches, workingMode }) => {
      const current = useAppStore.getState().agentStatusByPaneKey.get(PANE_KEY) as AgentStatusEntry
      useAppStore.setState({
        agentStatusByPaneKey: acceptedAgentStatuses([
          [PANE_KEY, { ...current, state, workingMode }]
        ]),
        acknowledgedAgentsByPaneKey: acknowledged ? { [PANE_KEY]: now } : {}
      })
      const select = createSidebarActivityFilterSelector()
      expect([...(select(useAppStore.getState()) ?? [])]).toEqual(matches ? ['local|wt-1'] : [])
    }
  )

  it('expires working membership, reuses equal output and ignores unrelated store writes', () => {
    const select = createSidebarActivityFilterSelector()
    const keys = select(useAppStore.getState())
    expect([...(keys ?? [])]).toEqual(['local|wt-1'])
    useAppStore.setState({ sidebarWidth: 400 })
    expect(select(useAppStore.getState())).toBe(keys)
    vi.mocked(Date.now).mockReturnValue(now + 86_400_000)
    useAppStore.setState({ agentStatusEpoch: 1 })
    expect([...(select(useAppStore.getState()) ?? [])]).toEqual([])
  })

  it('retains an opened result after acknowledgement until selection changes and resets on disable', () => {
    const select = createSidebarActivityFilterSelector()
    const current = useAppStore.getState().agentStatusByPaneKey.get(PANE_KEY) as AgentStatusEntry
    useAppStore.setState({
      agentStatusByPaneKey: acceptedAgentStatuses([[PANE_KEY, { ...current, state: 'done' }]])
    })
    expect([...(select(useAppStore.getState()) ?? [])]).toEqual(['local|wt-1'])
    useAppStore.setState({
      activeWorktreeId: 'wt-1',
      activeWorkspaceExecutionHostId: 'local',
      acknowledgedAgentsByPaneKey: { [PANE_KEY]: now }
    })
    expect([...(select(useAppStore.getState()) ?? [])]).toEqual(['local|wt-1'])
    useAppStore.setState({ activeWorktreeId: 'quiet' })
    expect([...(select(useAppStore.getState()) ?? [])]).toEqual([])
    useAppStore.setState({ workspaceActivityOnly: false })
    expect(select(useAppStore.getState())).toBeNull()
    useAppStore.setState({ workspaceActivityOnly: true, activeWorktreeId: 'wt-1' })
    expect([...(select(useAppStore.getState()) ?? [])]).toEqual([])
  })

  it('keeps same-id host copies separate and composes activity with text and color filtering', () => {
    const local = { ...makeWorktree(), hostId: 'local' as const, colorTag: '#aabbcc' }
    const remote = { ...local, hostId: 'ssh:box' as const }
    useAppStore.setState({
      worktreesByRepo: { 'repo-1': [local, remote] },
      showSleepingWorkspaces: true,
      workspaceColoredProjectsOnly: true,
      workspaceProjectQuery: 'feature'
    })
    const state = useAppStore.getState()
    const repoMap = new Map(state.repos.map((repo) => [repo.id, repo]))
    const keys = [local, remote].map(getWorktreeHostIdentity)
    const options = {
      ...buildVisibleWorktreeOptionsFromState(
        state,
        new Map(),
        repoMap,
        selectSidebarActivityWorkspaceKeys(state)
      ),
      sortedByHostIdentity: true
    }
    expect(
      computeVisibleWorktrees(state.worktreesByRepo, keys, options).map(getWorktreeHostIdentity)
    ).toEqual(['local|wt-1'])
    expect(
      computeVisibleWorktrees(state.worktreesByRepo, keys, { ...options, projectQuery: 'missing' })
    ).toEqual([])
    expect(
      computeVisibleWorktrees(
        {
          'repo-1': [
            { ...local, colorTag: null },
            { ...remote, colorTag: null }
          ]
        },
        keys,
        options
      )
    ).toEqual([])
  })

  it('lifts only activity scope for an explicit reveal of a quiet workspace', () => {
    revealWorktreeInActivityFilter(useAppStore.getState(), { ...makeWorktree(), hostId: 'local' })
    expect(useAppStore.getState().workspaceActivityOnly).toBe(true)
    revealWorktreeInActivityFilter(useAppStore.getState(), {
      ...makeWorktree(),
      id: 'quiet',
      hostId: 'local'
    })
    expect(useAppStore.getState().workspaceActivityOnly).toBe(false)
  })
})
