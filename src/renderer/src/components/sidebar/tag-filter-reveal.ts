import type { Repo } from '../../../../shared/repository/repo-types'
import { getSidebarLineageParentsByIdentity } from '../../../../shared/sidebar-list/lineage/worktree-lineage-projection'
import type { WorktreeLineage } from '../../../../shared/worktree/lineage-types'
import { getWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import type { Worktree } from '../../../../shared/worktree/types'
import {
  getWorkspaceFilterLabels,
  revealWorkspaceTagFilter
} from '../../../../shared/workspace-view/workspace-tag-filter'
import { getDesktopWorkspaceTagFacts } from './worktree-list/listing/desktop-workspace-row-facts'
import { getLineageAncestorIndex } from './worktree-list/listing/visible-worktree-indexes'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'

/** Loosens the tag filter just enough to show `worktree`; writes nothing when it already shows. */
export function revealWorktreeInTagFilter(
  state: {
    workspaceTagFilter: readonly string[]
    setWorkspaceTagFilter: (entries: readonly string[]) => void
    repos: readonly Repo[]
    worktreesByRepo: Record<string, Worktree[]>
    worktreeLineageById: Readonly<Record<string, WorktreeLineage>>
  },
  worktree: Worktree
): void {
  // Why ancestors: a child hidden only by its parent's label must lift that label.
  const parentByIdentity = getSidebarLineageParentsByIdentity(
    state.worktreeLineageById,
    getLineageAncestorIndex(selectWorktreesByRepo(state))
  )
  const labels = getWorkspaceFilterLabels(
    getDesktopWorkspaceTagFacts(
      worktree,
      new Map(state.repos.map((repo) => [repo.id, repo])),
      (row) => parentByIdentity.get(getWorktreeHostIdentity(row))
    )
  )
  const current = state.workspaceTagFilter
  const next = revealWorkspaceTagFilter(current, labels)
  if (next.length !== current.length || next.some((entry, index) => entry !== current[index])) {
    state.setWorkspaceTagFilter(next)
  }
}
