import { shallow } from 'zustand/shallow'
import type { AppState } from '@/store/types'
import { getIndexedAllWorktrees } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { getIndexedRepoMap } from '@/store/repos/repository-catalog-index'
import { selectSidebarLineageParentIdentities } from '@/store/slices/worktrees/metadata/cross-store-lineage-parents'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { createHostScopedRepoOf } from '../../../../shared/sidebar-list/sidebar-feed-index'
import type { WorktreeOccurrence } from '../../../../shared/worktree-occurrence-plan'
import { getWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import {
  getSettingsFocusedExecutionHostId,
  getWorktreeExecutionHostId
} from '../../../../shared/execution-host'
import { getHostSectionCollapseKey } from '../../../../shared/sidebar-list/host-section-collapse'
import { getProjectGroupHeaderKey } from '../../../../shared/sidebar-list/group-keys'
import {
  buildActivityTabHostIndex,
  resolveActivityExecutionHostId
} from '../activity/activity-event-builder-context'
import type { DashboardAgentRow } from '../dashboard/useDashboardData'
import {
  createWorktreeAgentRowsCache,
  startWorktreeAgentRowsCachePass,
  finishWorktreeAgentRowsCachePass,
  selectWorktreeAgentRowsCached
} from '../dashboard/worktree-agent-rows-cache'
import {
  selectWorktreeAgentOrchestrationIndex,
  EMPTY_WORKTREE_AGENT_ORCHESTRATION
} from './workspace-card/activity/worktree-agent-orchestration-index'
import { planSidebarRowsFromState } from './worktree-list/listing/rendered-sidebar-worktree-order'
import { readHiddenVmCheckouts, withoutHiddenVmWorktrees } from '@/lib/vm-create-hidden-checkouts'
import type { Worktree } from '../../../../shared/worktree/types'
import { readProjectBaseRefCatalog } from './project-base-ref-catalog'

type AgentWorkspace = { worktree: Worktree; agents: DashboardAgentRow[] }
export type SidebarAgentRevealTargets = {
  workspaces: readonly AgentWorkspace[]
  collapsedKeysToRemove: ReadonlySet<string>
}

/** Use the sidebar's row builder for all agent states, independently of filters or mounted cards. */
export function createSidebarAgentRevealSelector(): (state: AppState) => SidebarAgentRevealTargets {
  const cache = createWorktreeAgentRowsCache()
  let inputs: readonly unknown[] = []
  let result: SidebarAgentRevealTargets = { workspaces: [], collapsedKeysToRemove: new Set() }
  let planInputs: readonly unknown[] = []
  let rowPlan: ReturnType<typeof planSidebarRowsFromState> | undefined
  return (state) => {
    const orchestration = selectWorktreeAgentOrchestrationIndex(state)
    const baseRefs = readProjectBaseRefCatalog()
    const nextPlanInputs = [
      state.repos,
      selectWorktreesByRepo(state),
      selectFolderWorkspaces(state),
      state.projectGroups,
      state.projects,
      state.projectHostSetups,
      state.worktreeLineageById,
      state.workspaceLineageByChildKey,
      selectSidebarLineageParentIdentities(state),
      baseRefs.defaultBaseRefs,
      baseRefs.localBranchRefs,
      state.settings,
      readHiddenVmCheckouts()
    ]
    const nextInputs = [
      ...nextPlanInputs,
      state.agentStatusByPaneKey,
      state.agentStatusEpoch,
      state.retainedAgentsByPaneKey,
      state.migrationUnsupportedByPtyId,
      state.tabsByWorktree,
      state.unifiedTabsByWorktree,
      state.terminalLayoutsByTabId,
      state.runtimePaneTitlesByTabId,
      state.ptyIdsByTabId,
      state.paneForegroundAgentByPaneKey,
      orchestration
    ]
    if (shallow(inputs, nextInputs)) {
      return result
    }
    inputs = nextInputs
    if (!rowPlan || !shallow(planInputs, nextPlanInputs)) {
      planInputs = nextPlanInputs
      const worktrees = withoutHiddenVmWorktrees(
        getIndexedAllWorktrees(selectWorktreesByRepo(state)).filter((row) => !row.isArchived),
        readHiddenVmCheckouts()
      )
      const unfiltered: AppState = {
        ...state,
        groupBy: 'repo',
        sortBy: 'manual',
        projectOrderBy: 'manual',
        filterRepoIds: [],
        visibleWorkspaceHostIds: null,
        workspaceHostScope: 'all',
        workspaceColoredProjectsOnly: false,
        folderWorkspaces: selectFolderWorkspaces(state).filter((row) => !row.isArchived)
      }
      rowPlan = planSidebarRowsFromState(unfiltered, worktrees)
    }
    const plan = rowPlan
    const allRows = [...plan.occurrencePlan.preferredByIdentity.values()].map(({ row }) => row)
    const byId = new Map<string, Worktree[]>()
    const copiesByIdentity = new Map<string, WorktreeOccurrence<Worktree>[]>()
    for (const section of plan.occurrencePlan.bySection.values()) {
      for (const occurrence of section) {
        const identity = getWorktreeHostIdentity(occurrence.row)
        const copies = copiesByIdentity.get(identity) ?? []
        copies.push(occurrence)
        copiesByIdentity.set(identity, copies)
      }
    }
    for (const row of allRows) {
      const bucket = byId.get(row.id) ?? []
      bucket.push(row)
      byId.set(row.id, bucket)
    }
    const hostIndex = buildActivityTabHostIndex(state.unifiedTabsByWorktree)
    const workspaces: AgentWorkspace[] = []
    const keys = new Set<string>()
    const defaultHostId = getSettingsFocusedExecutionHostId(state.settings)
    const repoOf = createHostScopedRepoOf(state.repos, getIndexedRepoMap(state.repos))
    startWorktreeAgentRowsCachePass(cache)
    for (const [worktreeId, owners] of byId) {
      const agents = selectWorktreeAgentRowsCached({
        state,
        worktreeId,
        orchestration: orchestration.get(worktreeId) ?? EMPTY_WORKTREE_AGENT_ORCHESTRATION,
        now: Date.now(),
        generation: state.agentStatusEpoch,
        cache
      })
      for (const worktree of owners) {
        const repo = repoOf(worktree)
        const hostId = getWorktreeExecutionHostId(worktree, repo, defaultHostId)
        const ownedAgents = agents.filter((agent) => {
          const owner = resolveActivityExecutionHostId(
            { worktreeId, tab: agent.tab },
            agent.entry,
            agent.tab.ptyId,
            hostIndex
          )
          return owner ? owner === hostId : owners.length === 1
        })
        const occurrence = plan.occurrencePlan.preferredByIdentity.get(
          getWorktreeHostIdentity(worktree)
        )
        if (ownedAgents.length === 0 || !occurrence) {
          continue
        }
        workspaces.push({ worktree, agents: ownedAgents })
        keys.add(`host:${hostId}`)
        let parent = occurrence.parent
        while (parent) {
          if (parent.childGroupKey) {
            keys.add(parent.childGroupKey)
          }
          parent = parent.parent
        }
        for (const copy of copiesByIdentity.get(getWorktreeHostIdentity(worktree)) ?? []) {
          for (
            let path: typeof copy.sectionPath | undefined = copy.sectionPath;
            path;
            path = path.parent
          ) {
            keys.add(path.key)
            keys.add(getHostSectionCollapseKey(path.key, hostId))
          }
          if (copy.owningSectionKey) {
            keys.add(copy.owningSectionKey)
          }
        }
        let groupId = repo?.projectGroupId
        const seen = new Set<string>()
        while (groupId && !seen.has(groupId)) {
          seen.add(groupId)
          keys.add(getProjectGroupHeaderKey(groupId))
          groupId = state.projectGroups.find((group) => group.id === groupId)?.parentGroupId
        }
      }
    }
    finishWorktreeAgentRowsCachePass(cache)
    result = { workspaces, collapsedKeysToRemove: keys }
    return result
  }
}
