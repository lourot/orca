import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { shallow } from 'zustand/shallow'
import type { AppState } from '@/store/types'
import { getIndexedAllWorktrees } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { getIndexedRepoMap } from '@/store/repos/repository-catalog-index'
import { selectSidebarLineageParentIdentities } from '@/store/slices/worktrees/metadata/cross-store-lineage-parents'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { createHostScopedRepoOf } from '../../../../shared/sidebar-list/feed/sidebar-feed-index'
import type { WorktreeOccurrence } from '../../../../shared/sidebar-list/lineage/worktree-occurrence-plan'
import { getWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import {
  getSettingsFocusedExecutionHostId,
  getWorktreeExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { getHostSectionCollapseKey } from '../../../../shared/sidebar-list/hosts/host-section-collapse'
import { getProjectGroupHeaderKey } from '../../../../shared/sidebar-list/sections/group-keys'
import type { DashboardAgentRow } from '../dashboard/rows/dashboard-agent-row'
import {
  getSharedWorktreeAgentRowsSelector,
  worktreeAgentProjectionInputs
} from './workspace-card/activity/worktree-agent-rows-projection'
import { planSidebarRowsFromState } from './worktree-list/listing/rendered-sidebar-worktree-order'
import {
  readHiddenVmCheckouts,
  withoutHiddenVmWorktrees
} from '@/runtime/ephemeral-vm/vm-create-hidden-checkouts'
import type { Worktree } from '../../../../shared/worktree/types'
import { readProjectBaseRefCatalog } from './project-base-ref-catalog'

type AgentWorkspace = { worktree: Worktree; agents: DashboardAgentRow[] }
export type SidebarAgentRevealTargets = {
  workspaces: readonly AgentWorkspace[]
  collapsedKeysToRemove: ReadonlySet<string>
}

/** Use the sidebar's row builder for all agent states, independently of filters or mounted cards. */
export function createSidebarAgentRevealSelector(): (state: AppState) => SidebarAgentRevealTargets {
  let inputs: readonly unknown[] = []
  let result: SidebarAgentRevealTargets = { workspaces: [], collapsedKeysToRemove: new Set() }
  let planInputs: readonly unknown[] = []
  let rowPlan: ReturnType<typeof planSidebarRowsFromState> | undefined
  return (state) => {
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
      selectSidebarLineageParentIdentities(state, readRuntimeStatuses()),
      baseRefs.defaultBaseRefs,
      baseRefs.localBranchRefs,
      state.settings,
      readHiddenVmCheckouts()
    ]
    const nextInputs = [
      ...nextPlanInputs,
      ...worktreeAgentProjectionInputs(state),
      state.agentStatusEpoch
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
      rowPlan = planSidebarRowsFromState(unfiltered, readRuntimeStatuses(), worktrees)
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
    const workspaces: AgentWorkspace[] = []
    const keys = new Set<string>()
    const defaultHostId = getSettingsFocusedExecutionHostId(state.settings)
    const repoOf = createHostScopedRepoOf(state.repos, getIndexedRepoMap(state.repos))
    for (const [worktreeId, owners] of byId) {
      for (const worktree of owners) {
        const repo = repoOf(worktree)
        const hostId = getWorktreeExecutionHostId(worktree, repo, defaultHostId)
        // Host-scoped rows, so a workspace id shared across hosts reveals only the copy running agents.
        const ownedAgents = getSharedWorktreeAgentRowsSelector(worktreeId, hostId)(state)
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
    result = { workspaces, collapsedKeysToRemove: keys }
    return result
  }
}
