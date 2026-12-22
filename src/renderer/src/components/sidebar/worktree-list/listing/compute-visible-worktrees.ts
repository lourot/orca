import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { HiddenProjects } from '../../../../../../shared/project/catalog/hidden-projects'
import type { TerminalTab } from '../../../../../../shared/workspace-layout/terminal-tab-types'
import type { WorktreeLineage } from '../../../../../../shared/worktree/lineage-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { getWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'
import type {
  ExecutionHostId,
  ExecutionHostScope
} from '../../../../../../shared/execution-host/execution-host'
import { getIndexedAllWorktrees } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import {
  selectVisibleSidebarWorktrees,
  withoutBotListedWorktrees
} from '../../../../../../shared/sidebar-list/selection/visible-worktrees'
import {
  getSidebarLineageParentsByIdentity,
  type SidebarLineageParentIdentities
} from '../../../../../../shared/sidebar-list/lineage/worktree-lineage-projection'
import { buildDesktopWorkspaceRowFactReader } from './desktop-workspace-row-facts'
import { sidebarWorkspaceRowFilters } from '../controls/sidebar-filter-actions'
import { getLineageAncestorIndex, getSortedWorktreeRankIndex } from './visible-worktree-indexes'
import { getProjectHeaderLabelsByRepoId } from '../../../../../../shared/workspace-view/workspace-project-query'
import { buildColoredWorktreeProjectPredicate } from '../../colored-project-filter'

// Separate store binding avoids attention-slice import cycles; shared builders retain the filter rules.

export type VisibleWorktreeOptions = {
  filterRepoIds: readonly string[]
  workspaceTagFilter: readonly string[]
  /** The sidebar's typed project/tag/title filter; surfaces that ignore it (board, notification mute) omit it. */
  projectQuery?: string
  workspaceColoredProjectsOnly?: boolean
  matchesActivity?: (worktree: Worktree) => boolean
  showSleepingWorkspaces: boolean
  tabsByWorktree: Record<string, Pick<TerminalTab, 'id'>[]> | null
  ptyIdsByTabId: Record<string, string[]> | null
  browserTabsByWorktree?: Record<string, { id: string }[]> | null
  worktreeIdsWithLiveAgent: ReadonlySet<string>
  worktreeIdsWithStructuredChat?: ReadonlySet<string>
  hideDefaultBranchWorkspace: boolean
  hideAutomationGeneratedWorkspaces: boolean
  hideCliCreatedWorkspaces: boolean
  hideDetachedHeadWorkspaces: boolean
  hideWorkspacesFromOtherDevices: boolean
  pairedDeviceIdsByEnvironment: ReadonlyMap<string, string>
  alwaysShowDefaultBranchWorkspace?: boolean
  repoMap: Map<string, Repo>
  hiddenProjects: HiddenProjects
  workspaceHostScope: ExecutionHostScope
  visibleWorkspaceHostIds?: readonly ExecutionHostId[] | null
  defaultHostId: ExecutionHostId
  worktreeLineageById: Record<string, WorktreeLineage>
  /** selectSidebarLineageParentIdentities: present only while a store holds a cross-store parent. */
  lineageParentIdentities?: SidebarLineageParentIdentities
  injectLineageAncestors?: boolean
  displayParents?: ReadonlyMap<string, Worktree>
  preserveLineageParentOrder?: boolean
  forcedVisibleWorktreeIds?: readonly string[]
  /** The sorted keys are host identities (the stamp sort's), not bare ids, so a same-id pair keeps two ranks. */
  sortedByHostIdentity?: boolean
  /** Exempt from the sleeping sweep only; unlike forcedVisibleWorktreeIds, every other filter still applies. */
  sleepingSweepExemptWorktreeIds?: ReadonlySet<string>
  /** Host identities listed under their bot instead of their project; not a filter, so muting and filter counts ignore it. */
  botListedWorktreeIdentities?: ReadonlySet<string>
}

function normalizeWorktreePathKey(hostId: string | undefined, worktreePath: string): string {
  const normalized = worktreePath.replaceAll('\\', '/').replace(/\/+$/, '')
  const canonical = /^[A-Za-z]:\//.test(normalized) ? normalized.toLowerCase() : normalized
  return `${hostId ?? 'local'}::${canonical}`
}

function withoutCompanionTaskFolderWorktrees(rows: readonly Worktree[]): readonly Worktree[] {
  const companionKeys = new Set<string>()
  for (const row of rows) {
    if (!row.taskFolderMembers || row.taskFolderMembers.length <= 1) {
      continue
    }
    const anchorKey = normalizeWorktreePathKey(row.hostId, row.path)
    for (const member of row.taskFolderMembers) {
      if (!member.checkoutPath) {
        continue
      }
      const memberKey = normalizeWorktreePathKey(row.hostId, member.checkoutPath)
      if (memberKey !== anchorKey) {
        companionKeys.add(memberKey)
      }
    }
  }
  if (companionKeys.size === 0) {
    return rows
  }
  return rows.filter((row) => !companionKeys.has(normalizeWorktreePathKey(row.hostId, row.path)))
}

export function computeVisibleWorktrees(
  worktreesByRepo: Record<string, Worktree[]>,
  sortedKeys: readonly string[],
  opts: VisibleWorktreeOptions
): Worktree[] {
  const rankByKey = getSortedWorktreeRankIndex(sortedKeys)
  const keyOf = opts.sortedByHostIdentity
    ? getWorktreeHostIdentity
    : (worktree: Worktree) => worktree.id
  const ancestorByIdentity = getLineageAncestorIndex(worktreesByRepo)
  const rows = withoutCompanionTaskFolderWorktrees(
    withoutBotListedWorktrees(
      getIndexedAllWorktrees(worktreesByRepo),
      opts.botListedWorktreeIdentities
    )
  )
  const matchesProject = opts.workspaceColoredProjectsOnly
    ? buildColoredWorktreeProjectPredicate(rows, opts.repoMap, opts.defaultHostId)
    : null
  // Same parent the sidebar nests under and re-injects, so a child inherits what it shows under.
  const parentByIdentity =
    opts.displayParents ??
    getSidebarLineageParentsByIdentity(
      opts.worktreeLineageById,
      ancestorByIdentity,
      opts.lineageParentIdentities
    )
  return selectVisibleSidebarWorktrees({
    rows: matchesProject ? rows.filter(matchesProject) : rows,
    ancestorByIdentity: matchesProject
      ? new Map([...ancestorByIdentity].filter(([, row]) => matchesProject(row)))
      : ancestorByIdentity,
    rankOf: (worktree) => rankByKey.get(keyOf(worktree)),
    filters: sidebarWorkspaceRowFilters(opts),
    facts: buildDesktopWorkspaceRowFactReader({
      ...opts,
      lineageParentOf: (worktree) => parentByIdentity.get(getWorktreeHostIdentity(worktree))
    }),
    worktreeLineageById: opts.worktreeLineageById,
    lineageParentIdentities: opts.lineageParentIdentities,
    filterRepoIds: opts.filterRepoIds,
    injectLineageAncestors: opts.injectLineageAncestors,
    displayParents: opts.displayParents,
    preserveLineageParentOrder: opts.preserveLineageParentOrder,
    forcedVisibleWorktreeIds: opts.forcedVisibleWorktreeIds,
    projectQuery: opts.projectQuery,
    matchesActivity: opts.matchesActivity,
    projectLabelOf: opts.projectQuery?.trim() ? projectLabelReader(opts.repoMap) : undefined
  })
}

/** Folder workspaces sit under a project group, not a repo header, so only their tags can match here. */
function projectLabelReader(
  repoMap: ReadonlyMap<string, Repo>
): (worktree: Worktree) => string | null {
  const labels = getProjectHeaderLabelsByRepoId(repoMap.values())
  return (worktree) => labels.get(worktree.repoId) ?? null
}

export function computeVisibleWorktreeIds(
  worktreesByRepo: Record<string, Worktree[]>,
  sortedKeys: readonly string[],
  opts: VisibleWorktreeOptions
): string[] {
  return computeVisibleWorktrees(worktreesByRepo, sortedKeys, opts).map((worktree) => worktree.id)
}
