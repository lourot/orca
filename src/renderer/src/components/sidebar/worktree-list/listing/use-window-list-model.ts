import { useProjectWorktreeParents } from '../../use-project-worktree-parents'
import { sidebarHasLabelFilter } from '../controls/sidebar-filter-actions'
import type { SidebarListModel, SidebarListModelArgs } from './sidebar-list-model'
import { useSidebarExternalWorktreeCards } from './use-external-worktree-cards'
import { useSidebarHostVisibleScope } from './use-host-visible-scope'
import { useSidebarSectionRows } from './use-section-rows'
import { useSidebarWorktreeSortOrder } from './use-sort-order'
import { useOrderHeldWhileEngaged } from './use-order-hold'
import { useVisibleSidebarWorktrees } from './use-visible-worktrees'

export function useWindowSidebarListModel(args: SidebarListModelArgs): SidebarListModel {
  const { filterState, sortBy, repoMap, repos, defaultHostId } = args
  const projectParents = useProjectWorktreeParents(args)
  const sortedIds = useOrderHeldWhileEngaged(
    useSidebarWorktreeSortOrder({ repoMap, sortBy }),
    sortBy
  )
  const { visibleWorktrees, pairedDeviceIdsByEnvironment, botListedWorktreeIdentities } =
    useVisibleSidebarWorktrees({
      filterState,
      projectParents,
      sortBy,
      sortedIds,
      repoMap,
      worktreeLineageById: args.worktreeLineageById,
      defaultHostId,
      agentSendTargetWorktreeId: args.agentSendTargetWorktreeId,
      matchesActivity: args.matchesActivity
    })
  const visibleScope = useSidebarHostVisibleScope({
    filterState,
    defaultHostId,
    repos,
    projectGroups: args.projectGroups,
    folderWorkspaces: args.folderWorkspaces,
    pairedDeviceIdsByEnvironment,
    botListedWorktreeIdentities,
    matchesActivity: args.matchesActivity
  })
  const labelFilterActive = sidebarHasLabelFilter(filterState)
  const externalWorktreeCards = useSidebarExternalWorktreeCards({
    repos,
    visibleReposForRows: visibleScope.visibleReposForRows,
    detectedWorktreesByRepo: args.detectedWorktreesByRepo,
    filterRepoIds: filterState.filterRepoIds,
    visibleWorktrees: labelFilterActive ? visibleWorktrees : undefined
  })
  const rowModel = useSidebarSectionRows({
    projectParents,
    groupBy: args.groupBy,
    sortBy: args.sortBy,
    projectOrderBy: args.projectOrderBy,
    pinnedDisplayPolicy: args.pinnedDisplayPolicy,
    defaultHostId,
    worktrees: visibleWorktrees,
    repos,
    repoMap,
    worktreeMap: filterState.workspaceColoredProjectsOnly
      ? new Map(visibleWorktrees.map((worktree) => [worktree.id, worktree]))
      : args.worktreeMap,
    worktreeLineageById: args.worktreeLineageById,
    prCache: args.prCache,
    settings: args.settings,
    workspaceStatuses: args.workspaceStatuses,
    effectiveCollapsedGroups: args.collapsedGroups,
    agentSendTargetWorktreeId: args.agentSendTargetWorktreeId,
    projectGrouping: args.projectGrouping,
    visibleReposForRows: visibleScope.visibleReposForRows,
    visibleProjectGroupsForRows: visibleScope.visibleProjectGroupsForRows,
    visibleFolderWorkspacesForRows: visibleScope.visibleFolderWorkspacesForRows,
    importedWorktreesByRepo: externalWorktreeCards.importedWorktreesByRepo,
    newExternalWorktreesInboxByRepo: externalWorktreeCards.newExternalWorktreesInboxByRepo,
    filterRepoIds: filterState.filterRepoIds,
    visibleWorkspaceHostIds: filterState.visibleWorkspaceHostIds,
    workspaceHostScope: filterState.workspaceHostScope,
    labelFilterActive
  })
  return { visibleWorktrees, visibleScope, externalWorktreeCards, rowModel }
}
