import type { AppState } from '@/store/types'
import { getIndexedAllWorktrees } from '@/store/worktree-repo-index'
import { selectFolderWorkspaces, selectWorktreesByRepo } from '@/store/workspace-record-selectors'
import {
  getSettingsFocusedExecutionHostId,
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host'
import type { FolderWorkspace } from '../../../../shared/folder-workspaces/folder-workspace-types'
import type { ProjectGroup } from '../../../../shared/project-group-types'
import type { Repo } from '../../../../shared/repo-types'
import { getFolderWorkspaceExecutionHostIdForRows } from '../../../../shared/sidebar-list/host-filtering'
import { projectGroupIdFromRepoId } from '../../../../shared/folder-workspaces/folder-workspace-worktree'
import { normalizeWorkspaceColorTag } from '../../../../shared/workspace-color-tag'
import type { Worktree } from '../../../../shared/worktree/types'

/** Qualify projects before other filters can remove their colored workspace. */
function buildColoredProjectPredicate<T extends { isArchived: boolean; colorTag?: string | null }>(
  rows: readonly T[],
  projectKeyOf: (row: T) => string
): (row: T) => boolean {
  const projects = new Set(
    rows
      .filter((row) => !row.isArchived && normalizeWorkspaceColorTag(row.colorTag) !== null)
      .map(projectKeyOf)
  )
  return (row) => projects.has(projectKeyOf(row))
}

/** Keep repository projects independent, including copies on different execution hosts. */
export function buildColoredWorktreeProjectPredicate(
  rows: readonly Worktree[],
  repoMap: ReadonlyMap<string, Repo>,
  defaultHostId: ExecutionHostId
): (row: Worktree) => boolean {
  return buildColoredProjectPredicate(rows, (row) =>
    JSON.stringify([
      getWorktreeExecutionHostId(row, repoMap.get(row.repoId), defaultHostId),
      row.repoId
    ])
  )
}

/** Folder siblings share their owning group, independently of repositories in that group. */
export function filterFolderWorkspacesByColoredProject(
  rows: readonly FolderWorkspace[],
  groups: readonly ProjectGroup[],
  defaultHostId: ExecutionHostId,
  enabled: boolean | undefined
): readonly FolderWorkspace[] {
  if (!enabled) {
    return rows
  }
  const groupsById = new Map(groups.map((group) => [group.id, group]))
  return rows.filter(
    buildColoredProjectPredicate(rows, (row) =>
      JSON.stringify([
        getFolderWorkspaceExecutionHostIdForRows({
          folderWorkspace: row,
          projectGroup: groupsById.get(row.projectGroupId),
          defaultHostId
        }),
        row.projectGroupId
      ])
    )
  )
}

/** Lift the quick color filter only when an explicitly revealed workspace needs it. */
export function revealWorktreeInColoredProjectFilter(state: AppState, worktree: Worktree): void {
  if (!state.workspaceColoredProjectsOnly) {
    return
  }
  const defaultHostId = getSettingsFocusedExecutionHostId(state.settings)
  const groupId = projectGroupIdFromRepoId(worktree.repoId)
  const matches = groupId
    ? filterFolderWorkspacesByColoredProject(
        selectFolderWorkspaces(state),
        state.projectGroups,
        defaultHostId,
        true
      ).some(
        (row) =>
          `folder:${row.id}` === worktree.id &&
          (!worktree.hostId ||
            getFolderWorkspaceExecutionHostIdForRows({
              folderWorkspace: row,
              projectGroup: state.projectGroups.find((group) => group.id === row.projectGroupId),
              defaultHostId
            }) === worktree.hostId)
      )
    : buildColoredWorktreeProjectPredicate(
        getIndexedAllWorktrees(selectWorktreesByRepo(state)),
        new Map(state.repos.map((repo) => [repo.id, repo])),
        defaultHostId
      )(worktree)
  if (!matches) {
    state.setWorkspaceColoredProjectsOnly(false)
  }
}
