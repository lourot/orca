import type { FolderWorkspace } from '../folder-workspace-types'
import {
  buildWorkspaceTagFilterPredicate,
  deriveWorkspaceFolderLabel,
  getWorkspaceFilterLabels
} from '../workspace-view/workspace-tag-filter'

/**
 * Applies the Workspace options tag filter to folder workspaces, which the sidebar renders from
 * their own list rather than through the worktree row filters. Returns the input when it filters nothing.
 */
export function filterFolderWorkspacesByLabels(args: {
  folderWorkspaces: readonly FolderWorkspace[]
  workspaceTagFilter: readonly string[]
}): readonly FolderWorkspace[] {
  const keepByTags = buildWorkspaceTagFilterPredicate(args.workspaceTagFilter)
  if (!keepByTags) {
    return args.folderWorkspaces
  }
  return args.folderWorkspaces.filter((folder) =>
    keepByTags(
      getWorkspaceFilterLabels({
        tags: folder.tags ?? [],
        derivedLabels: [deriveWorkspaceFolderLabel(folder.folderPath)].filter(
          (label): label is string => label !== null
        )
      })
    )
  )
}
