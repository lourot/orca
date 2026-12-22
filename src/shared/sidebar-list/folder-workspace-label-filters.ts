import type { FolderWorkspace } from '../folder-workspaces/folder-workspace-types'
import type { ProjectGroup } from '../project/groups/project-group-types'
import { buildWorkspaceProjectQueryPredicate } from '../workspace-view/workspace-project-query'
import {
  buildWorkspaceTagFilterPredicate,
  deriveWorkspaceFolderLabel,
  getWorkspaceFilterLabels
} from '../workspace-view/workspace-tag-filter'

/**
 * Applies the Workspace options tag filter and the typed project/tag/title query to folder workspaces,
 * which the sidebar renders from their own list rather than through the worktree row filters.
 * A folder workspace's project header is its project group's name. Returns the input when nothing filters.
 */
export function filterFolderWorkspacesByLabels(args: {
  folderWorkspaces: readonly FolderWorkspace[]
  workspaceTagFilter: readonly string[]
  projectQuery?: string
  projectGroups?: readonly Pick<ProjectGroup, 'id' | 'name'>[]
}): readonly FolderWorkspace[] {
  const keepByTags = buildWorkspaceTagFilterPredicate(args.workspaceTagFilter)
  const matchesQuery = buildWorkspaceProjectQueryPredicate(args.projectQuery ?? '')
  if (!keepByTags && !matchesQuery) {
    return args.folderWorkspaces
  }
  const groupNames = new Map((args.projectGroups ?? []).map((group) => [group.id, group.name]))
  return args.folderWorkspaces.filter(
    (folder) =>
      (!keepByTags ||
        keepByTags(
          getWorkspaceFilterLabels({
            tags: folder.tags ?? [],
            derivedLabels: [deriveWorkspaceFolderLabel(folder.folderPath)].filter(
              (label): label is string => label !== null
            )
          })
        )) &&
      (!matchesQuery ||
        matchesQuery(groupNames.get(folder.projectGroupId) ?? null, folder.tags, folder.name))
  )
}
