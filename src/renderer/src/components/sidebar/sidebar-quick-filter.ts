import type { Worktree } from '../../../../shared/worktree/types'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { FolderWorkspace } from '../../../../shared/folder-workspaces/folder-workspace-types'
import type { ProjectGroup } from '../../../../shared/project/groups/project-group-types'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { folderWorkspaceToWorktree } from '../../../../shared/folder-workspaces/folder-workspace-worktree'
import { getFolderWorkspaceExecutionHostIdForRows } from '../../../../shared/sidebar-list/hosts/host-filtering'
import { filterFolderWorkspacesByLabels } from '../../../../shared/sidebar-list/folder-workspace-label-filters'
import {
  buildWorkspaceProjectQueryPredicate,
  getProjectHeaderLabelsByRepoId
} from '../../../../shared/workspace-view/workspace-project-query'
import {
  buildColoredWorktreeProjectPredicate,
  filterFolderWorkspacesByColoredProject
} from './colored-project-filter'
import { sidebarActivityIdentity } from './sidebar-activity-filter'
import {
  sidebarHasLabelFilter,
  type SidebarFilterState
} from './worktree-list/controls/sidebar-filter-actions'

/** The desktop's transient quick filters over main-owned rows; no preferences enter the host feed. */
export function buildSidebarQuickFilter(args: {
  filterState: SidebarFilterState
  repos: readonly Repo[]
  worktrees: readonly Worktree[]
  folderWorkspaces: readonly FolderWorkspace[]
  projectGroups: readonly ProjectGroup[]
  defaultHostId: ExecutionHostId
  matchesActivity?: (worktree: Worktree) => boolean
}): ((worktree: Worktree) => boolean) | undefined {
  const { filterState, defaultHostId, matchesActivity, folderWorkspaces } = args
  if (!sidebarHasLabelFilter(filterState)) {
    return undefined
  }
  const repoMap = new Map(args.repos.map((repo) => [repo.id, repo]))
  const query = buildWorkspaceProjectQueryPredicate(filterState.workspaceProjectQuery ?? '')
  const projectLabels = getProjectHeaderLabelsByRepoId(args.repos)
  const coloredProject = filterState.workspaceColoredProjectsOnly
    ? buildColoredWorktreeProjectPredicate(args.worktrees, repoMap, defaultHostId)
    : null
  const folders = filterFolderWorkspacesByLabels({
    folderWorkspaces: filterFolderWorkspacesByColoredProject(
      folderWorkspaces,
      args.projectGroups,
      defaultHostId,
      filterState.workspaceColoredProjectsOnly
    ),
    workspaceTagFilter: filterState.workspaceTagFilter,
    projectQuery: filterState.workspaceProjectQuery ?? '',
    projectGroups: args.projectGroups
  })
  const folderKeys = new Set(
    folders.map((folder) =>
      sidebarActivityIdentity(
        {
          ...folderWorkspaceToWorktree(folder),
          hostId: getFolderWorkspaceExecutionHostIdForRows({
            folderWorkspace: folder,
            projectGroup: args.projectGroups.find((group) => group.id === folder.projectGroupId),
            defaultHostId
          })
        },
        undefined,
        defaultHostId
      )
    )
  )
  return (worktree) => {
    if (matchesActivity && !matchesActivity(worktree)) {
      return false
    }
    if (worktree.id.startsWith('folder:')) {
      return folderKeys.has(sidebarActivityIdentity(worktree, undefined, defaultHostId))
    }
    return (
      (!coloredProject || coloredProject(worktree)) &&
      (!query ||
        query(projectLabels.get(worktree.repoId) ?? null, worktree.tags, worktree.displayName))
    )
  }
}
