import type { ExecutionHostId } from '../../execution-host/execution-host'
import type { FolderWorkspace } from '../../folder-workspaces/folder-workspace-types'
import { folderWorkspaceToWorktree } from '../../folder-workspaces/folder-workspace-worktree'
import type { ProjectGroup } from '../../project/groups/project-group-types'
import { getFolderWorkspaceExecutionHostIdForRows } from '../hosts/host-filtering'
import type { SidebarFeedWindowExtras } from '../sidebar-feed-extras'

/** Folder workspaces the activity filter keeps, judged as the worktree rows they render as. */
export function filterFoldersByActivity(
  folders: readonly FolderWorkspace[],
  context: {
    matchesActivity: SidebarFeedWindowExtras['matchesQuickFilter']
    projectGroups: readonly ProjectGroup[]
    defaultHostId: ExecutionHostId
  }
): readonly FolderWorkspace[] {
  const { matchesActivity, projectGroups, defaultHostId } = context
  if (!matchesActivity) {
    return folders
  }
  return folders.filter((folder) =>
    matchesActivity({
      ...folderWorkspaceToWorktree(folder),
      hostId: getFolderWorkspaceExecutionHostIdForRows({
        folderWorkspace: folder,
        projectGroup: projectGroups.find((group) => group.id === folder.projectGroupId),
        defaultHostId
      })
    })
  )
}

/**
 * Row-plan inputs the fork adds or narrows: project display parents, and under the activity filter
 * no imported worktrees, external-worktrees inbox or pending creations.
 */
export function activityRowSources<Creation>(
  extras: SidebarFeedWindowExtras,
  pendingCreations: Creation[]
) {
  const filtering = extras.matchesQuickFilter !== undefined
  return {
    projectParents: extras.projectParents,
    importedWorktreesByRepo: filtering ? new Map() : (extras.importedWorktreesByRepo ?? new Map()),
    newExternalWorktreesInboxByRepo: filtering
      ? new Map()
      : (extras.newExternalWorktreesInboxByRepo ?? new Map()),
    pendingCreations: filtering ? [] : pendingCreations
  }
}

/** Visibility inputs: upstream's forced-visible rows plus the fork's display parents and activity match. */
export function activityVisibilityInputs(extras: SidebarFeedWindowExtras) {
  return {
    forcedVisibleWorktreeIds: extras.forcedVisibleWorktreeIds,
    displayParents: extras.projectParents,
    matchesActivity: extras.matchesQuickFilter
  }
}
