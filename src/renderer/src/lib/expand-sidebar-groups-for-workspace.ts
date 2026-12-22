import { useAppStore } from '@/store'
import { getProjectHostSetupProjectionFromState } from '@/store/projects/project-host-setup-selector'
import { getIndexedRepoMap } from '@/store/repos/repository-catalog-index'
import {
  getIndexedAllWorktrees,
  getIndexedWorktreeMap
} from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { collectCollapsedGroupKeysHidingWorkspace } from '@/components/sidebar/worktree-list/navigation/collapsed-groups-hiding-workspace'
import { getPinnedWorktreeDisplayPolicy } from '../../../shared/sidebar-list/row-types'
import type { ExecutionHostId } from '../../../shared/execution-host/execution-host'
import { getSettingsFocusedExecutionHostId } from '../../../shared/execution-host/execution-host'
import type { Worktree } from '../../../shared/worktree/types'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'

/**
 * Un-collapse every sidebar group hiding `target`, persistently. Expand only —
 * no scroll, no activation.
 *
 * Pass the `Worktree` rather than its id whenever the caller holds one: a workspace
 * created moments ago may not have reached `worktreesByRepo` yet, and the lookup
 * would silently find nothing.
 */
export function expandSidebarGroupsForWorkspace(
  target: Worktree | string,
  executionHostId?: ExecutionHostId
): void {
  const state = useAppStore.getState()
  const worktreeId = typeof target === 'string' ? target : target.id
  // One id can name a row on two hosts, so narrow to the caller's host when known.
  const hostId = executionHostId ?? (typeof target === 'string' ? undefined : target.hostId)
  const storeWorktrees = getIndexedAllWorktrees(selectWorktreesByRepo(state))
  const worktrees =
    typeof target === 'string' || storeWorktrees.some((worktree) => worktree.id === target.id)
      ? storeWorktrees
      : [...storeWorktrees, target]
  const projection = getProjectHostSetupProjectionFromState(state)

  const collapsedGroupKeys = collectCollapsedGroupKeysHidingWorkspace(
    {
      worktrees,
      folderWorkspaces: selectFolderWorkspaces(state),
      repoMap: getIndexedRepoMap(state.repos),
      // The store's own map, not a copy: the lineage projection caches on its identity.
      worktreeMap: getIndexedWorktreeMap(selectWorktreesByRepo(state)),
      worktreeLineageById: state.worktreeLineageById,
      collapsedGroups: state.collapsedGroups,
      // Same rule the sidebar applies: any host filter scopes section collapse keys per host.
      hostScopedGroups:
        state.workspaceHostScope !== 'all' || state.visibleWorkspaceHostIds !== null,
      groupBy: state.groupBy,
      pinnedDisplayPolicy: getPinnedWorktreeDisplayPolicy(state.settings),
      defaultHostId: getSettingsFocusedExecutionHostId(state.settings),
      prCache: state.prCache,
      workspaceStatuses: state.workspaceStatuses,
      settings: state.settings,
      projectGroups: state.projectGroups ?? [],
      projectGrouping: {
        projects: projection.projects,
        projectHostSetups: projection.setups
      }
    },
    worktreeId,
    hostId
  )

  for (const groupKey of collapsedGroupKeys) {
    state.toggleCollapsedGroup(groupKey)
  }
}
