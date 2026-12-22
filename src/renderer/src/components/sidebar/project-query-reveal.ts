import { projectGroupIdFromRepoId } from '../../../../shared/folder-workspaces/folder-workspace-worktree'
import type { ProjectGroup } from '../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../shared/repository/repo-types'
import {
  buildWorkspaceProjectQueryPredicate,
  getProjectHeaderLabelsByRepoId
} from '../../../../shared/workspace-view/workspace-project-query'
import type { Worktree } from '../../../../shared/worktree/types'

/** Clears the sidebar's typed project/tag/title filter when it hides `worktree`; writes nothing otherwise. */
export function revealWorktreeInProjectQuery(
  state: {
    workspaceProjectQuery: string
    setWorkspaceProjectQuery: (query: string) => void
    repos: readonly Repo[]
    projectGroups: readonly Pick<ProjectGroup, 'id' | 'name'>[]
  },
  worktree: Pick<Worktree, 'repoId' | 'tags' | 'displayName'>
): void {
  const matches = buildWorkspaceProjectQueryPredicate(state.workspaceProjectQuery)
  if (!matches) {
    return
  }
  const projectGroupId = projectGroupIdFromRepoId(worktree.repoId)
  const label = projectGroupId
    ? (state.projectGroups.find((group) => group.id === projectGroupId)?.name ?? null)
    : (getProjectHeaderLabelsByRepoId(state.repos).get(worktree.repoId) ?? null)
  if (!matches(label, worktree.tags, worktree.displayName)) {
    state.setWorkspaceProjectQuery('')
  }
}
