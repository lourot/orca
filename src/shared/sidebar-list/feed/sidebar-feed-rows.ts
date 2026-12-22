import {
  ALL_EXECUTION_HOSTS_SCOPE,
  normalizeExecutionHostOrder,
  parseExecutionHostId
} from '../execution-host'
import { getLogicalRepoOrderRankById } from '../project-section-order'
import {
  filterFolderWorkspacesFromOtherDevices,
  isWorkspaceOwnedBySomeoneElse
} from '../workspace-creator-visibility'
import { getWorktreeHostIdentity } from '../worktree/host-qualified-identity'
import { collectActiveRowKeys } from './active-workspace'
import {
  buildFeedHostOptions,
  feedPairedDeviceIdsByEnvironment,
  feedWorktreeHostId,
  indexSidebarFeed,
  rankSidebarFeedWorktrees,
  type SidebarFeedIndex
} from './sidebar-feed-index'
import type { Worktree } from '../worktree/types'
import type { WorktreeLineage } from '../worktree/lineage-types'
import { folderWorkspaceToWorktree } from '../folder-workspaces/folder-workspace-worktree'
import { getEmptyProjectPlaceholderRepoIds } from './empty-project-placeholder-repos'
import {
  filterFolderWorkspacesForVisibleHosts,
  filterProjectGroupsForVisibleHosts,
  filterReposForVisibleHosts,
  getVisibleSidebarHostIdSet,
  getFolderWorkspaceExecutionHostIdForRows
} from './host-filtering'
import { deferHostSectionCollapse, scopeHostSectionCollapse } from './host-section-collapse'
import { orderHostSectionOptions } from './host-section-order'
import { addHostSectionRows } from './host-section-rows'

import type { SidebarFeedDomains } from './sidebar-feed-domains'
import { planSidebarRows } from '../sidebar-row-plan'
import type { FeedLineagePolicy } from './sidebar-feed-lineage-parents'
import { selectVisibleSidebarWorktrees } from './visible-worktrees'
import { isIdleWorkspaceActivity } from './workspace-activity-facts'
import { prGroupOfReviewFact } from './workspace-review-facts'

import type {
  SidebarFeedView,
  SidebarFeedCatalog,
  SidebarFeedRows,
  SidebarFeedWindowExtras,
  SidebarFeedPlan
} from './sidebar-feed-row-types'
export type {
  SidebarFeedView,
  SidebarFeedCatalog,
  SidebarFeedRows,
  SidebarFeedWindowExtras,
  SidebarFeedPlan
} from './sidebar-feed-row-types'

const NO_LINEAGE_MAP: Record<string, WorktreeLineage> = {}

/** Filters, groups and nests the feed's workspaces in `rankedIdentities` order; collapse comes after. */
export function planSidebarFeedRows(
  domains: SidebarFeedDomains,
  index: SidebarFeedIndex,
  catalog: SidebarFeedCatalog,
  view: SidebarFeedView,
  rankedIdentities: readonly string[],
  extras: SidebarFeedWindowExtras = {}
): SidebarFeedPlan {
  const { repos, projectGroups } = catalog
  const { defaultHostId, groupBy } = view
  const { workspaces, worktrees: allWorktrees, folderWorkspaces, repoMap } = index
  const byIdentity = new Map(workspaces.map((entry) => [entry.identity, entry]))
  const worktreeMap = new Map<string, Worktree>()
  const ancestorByIdentity = new Map<string, Worktree>()
  const worktreesByRepo: Record<string, Worktree[]> = {}
  for (const worktree of allWorktrees) {
    if (!worktreeMap.has(worktree.id)) {
      worktreeMap.set(worktree.id, worktree)
    }
    if (!worktree.isArchived) {
      ancestorByIdentity.set(getWorktreeHostIdentity(worktree), worktree)
    }
    const repoWorktrees = worktreesByRepo[worktree.repoId]
    if (repoWorktrees) {
      repoWorktrees.push(worktree)
    } else {
      worktreesByRepo[worktree.repoId] = [worktree]
    }
  }
  // Each row carries its own edge (sidebar-feed-worktrees.ts); an id-keyed map would keep one host's.
  const lineageById = NO_LINEAGE_MAP
  const retained = new Set(domains.retention?.retainedIds)
  const rankByIdentity = new Map(rankedIdentities.map((identity, rank) => [identity, rank]))
  const factsOf = (worktree: Worktree) => byIdentity.get(getWorktreeHostIdentity(worktree))?.facts
  const pairedDeviceIdsByEnvironment = feedPairedDeviceIdsByEnvironment(domains)
  const hiddenProjects = indexHiddenProjects(repos, defaultHostId)

  const visibleWorktrees = selectVisibleSidebarWorktrees({
    rows: withoutBotListedWorktrees(allWorktrees, extras.botListedWorktreeIdentities),
    ancestorByIdentity,
    rankOf: (worktree) => rankByIdentity.get(getWorktreeHostIdentity(worktree)),
    filters: view.filters,
    facts: {
      isArchived: (worktree) => worktree.isArchived,
      ...hiddenProjectRowFacts(hiddenProjects),
      isFolderWorkspace: () => false,
      repoId: (worktree) => worktree.repoId,
      hostId: (worktree) => feedWorktreeHostId(index, worktree, defaultHostId),
      isOtherClient: (worktree) =>
        isWorkspaceOwnedBySomeoneElse(worktree, pairedDeviceIdsByEnvironment),
      isDefaultBranch: (worktree) => factsOf(worktree)?.defaultBranch === true,
      isAutomationCreated: (worktree) => factsOf(worktree)?.automationCreated === true,
      isCliCreated: (worktree) => factsOf(worktree)?.cliCreated === true,
      isDetachedHead: (worktree) => factsOf(worktree)?.detachedHead === true,
      isMainWorktree: (worktree) => worktree.isMainWorktree,
      isSleeping: (worktree) => {
        const identity = getWorktreeHostIdentity(worktree)
        const activity = domains.activity.get(identity)
        return !retained.has(identity) && (!activity || isIdleWorkspaceActivity(activity))
      }
    },
    worktreeLineageById: lineageById,
    displayParents: extras.projectParents,
    lineageParentIdentities: index.lineageParentIdentities,
    filterRepoIds: view.filters.filterRepoIds,
    preserveLineageParentOrder: view.sortBy === 'manual',
    forcedVisibleWorktreeIds: extras.forcedVisibleWorktreeIds,
    matchesActivity: extras.matchesQuickFilter
  })

  const visibleHostIdSet = getVisibleSidebarHostIdSet(
    view.visibleWorkspaceHostIds,
    view.workspaceHostScope
  )
  const visibleRepos = filterReposForVisibleHosts(repos, visibleHostIdSet, defaultHostId)
  const hostVisibleFolderWorkspaces = filterFolderWorkspacesForVisibleHosts(
    withoutBotListedFolderWorkspaces(folderWorkspaces, extras.botListedWorktreeIdentities),
    projectGroups,
    visibleHostIdSet,
    defaultHostId
  )
  const deviceVisibleFolderWorkspaces = view.filters.hideWorkspacesFromOtherDevices
    ? filterFolderWorkspacesFromOtherDevices(
        hostVisibleFolderWorkspaces,
        pairedDeviceIdsByEnvironment
      )
    : hostVisibleFolderWorkspaces
  const matchesActivity = extras.matchesQuickFilter
  const visibleFolderWorkspaces = matchesActivity
    ? deviceVisibleFolderWorkspaces.filter((folder) =>
        matchesActivity({
          ...folderWorkspaceToWorktree(folder),
          hostId: getFolderWorkspaceExecutionHostIdForRows({
            folderWorkspace: folder,
            projectGroup: projectGroups.find((group) => group.id === folder.projectGroupId),
            defaultHostId
          })
        })
      )
    : deviceVisibleFolderWorkspaces
  const visibleProjectGroups = filterProjectGroupsForVisibleHosts(
    projectGroups,
    visibleHostIdSet,
    defaultHostId
  )
  const listed = new Set(workspaces.map((entry) => entry.worktree.id))
  const pendingCreations = [...domains.creations].flatMap(([creationId, creation]) =>
    creation.worktreeId !== undefined && listed.has(creation.worktreeId)
      ? []
      : [{ creationId, repoId: creation.repoId }]
  )
  const hostOptions = buildFeedHostOptions(domains, repos, view)
  const placeholderRepoIds = getEmptyProjectPlaceholderRepoIds({
    groupBy,
    repos: visibleRepos,
    worktreesByRepo,
    visibleWorktrees,
    filterRepoIds: view.filters.filterRepoIds,
    labelFilterActive: matchesActivity !== undefined
  })
  const plan = planSidebarRows({
    groupBy,
    sortBy: view.sortBy,
    worktrees: visibleWorktrees,
    repoMap,
    repos,
    repoOfWorktree: index.repoOf,
    prGroupOf: (worktree) =>
      prGroupOfReviewFact(domains.review.get(getWorktreeHostIdentity(worktree))),
    // The catalog's order, not the feed's repoOrder: only it places a paired server's projects.
    repoOrder: getLogicalRepoOrderRankById(repos.map((repo) => repo.id)),
    workspaceStatuses: view.workspaceStatuses,
    projectOrderBy: view.projectOrderBy,
    lineageById,
    lineageParentIdentities: index.lineageParentIdentities,
    worktreeMap,
    nestLineage: true,
    projectParents: extras.projectParents,
    projectGroups: visibleProjectGroups,
    placeholderRepoIds,
    importedWorktreesByRepo: matchesActivity
      ? new Map()
      : (extras.importedWorktreesByRepo ?? new Map()),
    newExternalWorktreesInboxByRepo: matchesActivity
      ? new Map()
      : (extras.newExternalWorktreesInboxByRepo ?? new Map()),
    pendingCreations: matchesActivity ? [] : pendingCreations,
    projectGrouping: catalog.projectGrouping,
    folderWorkspaces: visibleFolderWorkspaces,
    hostLabelById: new Map(hostOptions.map((host) => [host.id, host.label])),
    defaultHostId,
    pinnedDisplayPolicy: view.pinnedDisplayPolicy,
    filterRepoIds: view.filters.filterRepoIds,
    hiddenProjects
  })
  return {
    visibleWorktrees,
    plan,
    worktreeMap,
    lineageById,
    placeholderRepoIds,
    visibleProjectGroups,
    visibleFolderWorkspaces,
    orderedHostOptions: orderHostSectionOptions(
      hostOptions,
      normalizeExecutionHostOrder(view.workspaceHostOrder ?? domains.desktop?.workspaceHostOrder)
    ),
    hostScoped:
      view.workspaceHostScope !== ALL_EXECUTION_HOSTS_SCOPE || view.visibleWorkspaceHostIds !== null
  }
}

/** The planned rows under `collapsedGroups`, wrapped in host sections. */
export function renderSidebarFeedRows(
  planned: Pick<SidebarFeedPlan, 'plan' | 'orderedHostOptions' | 'hostScoped'>,
  view: Pick<
    SidebarFeedView,
    'workspaceHostScope' | 'visibleWorkspaceHostIds' | 'defaultHostId' | 'localHostLabel'
  >,
  collapsedGroups: ReadonlySet<string>,
  forceCollapseHosts = false
): Pick<SidebarFeedRows, 'rows' | 'sectionRows'> {
  const collapsed = new Set(collapsedGroups)
  const sectionsMayDraw = mayDrawHostSections({ ...view, hostOptions: planned.orderedHostOptions })
  const rows = planned.plan.render(
    planned.hostScoped ? deferHostSectionCollapse(collapsed, sectionsMayDraw) : collapsed
  )
  const sectioned = addHostSectionRows({
    rows,
    hostOptions: planned.orderedHostOptions,
    workspaceHostScope: view.workspaceHostScope,
    visibleWorkspaceHostIds: view.visibleWorkspaceHostIds,
    defaultHostId: view.defaultHostId,
    localHostLabel: view.localHostLabel,
    collapsedHostKeys: collapsed,
    forceCollapseHosts,
    preferProjectGrouping: true,
    getProjectGroupHostIds: planned.plan.getProjectGroupHostIds
  })
  const sectionRows = planned.hostScoped
    ? scopeHostSectionCollapse({ rows: sectioned, plannedRows: rows, collapsedGroups: collapsed })
    : sectioned
  return { rows, sectionRows }
}

/** Build from published host inputs through shared filters/grouping without a clock; transient window overlays/cards stay outside. */
export function buildSidebarFeedRows(
  domains: SidebarFeedDomains,
  catalog: SidebarFeedCatalog,
  view: SidebarFeedView,
  extras: SidebarFeedWindowExtras & FeedLineagePolicy = {}
): SidebarFeedRows {
  const index = indexSidebarFeed(domains, catalog.repos, extras)
  const ranked = rankSidebarFeedWorktrees(index, view.sortBy)
  const planned = planSidebarFeedRows(domains, index, catalog, view, ranked, extras)
  const { rows, sectionRows } = renderSidebarFeedRows(planned, view, view.collapsedGroups)
  const active = {
    worktreeId: domains.desktop?.desktopActive.worktreeId ?? null,
    hostId: parseExecutionHostId(domains.desktop?.desktopActive.hostId)?.id ?? null
  }
  return {
    visibleWorktrees: planned.visibleWorktrees,
    rows,
    sectionRows,
    activeRowKeys: collectActiveRowKeys(sectionRows, active)
  }
}
