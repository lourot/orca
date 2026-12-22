import type { WorktreeLineage } from '../worktree/lineage-types'
import type { Worktree } from '../worktree/types'
import { getWorktreeHostIdentity } from '../worktree/host-qualified-identity'
import { getWorktreeLineageGroupKey } from './sections/group-keys'
import { getSidebarLineageChildren } from './lineage/pinned-section-worktrees'
import type { WorktreeGroupBy } from './row-types'
import type { SidebarLineageParentIdentities } from './lineage/worktree-lineage-projection'

/** Row-plan input for project trees: same-project display parents by child host identity. */
export type ProjectTreeInput = { projectParents?: ReadonlyMap<string, Worktree> }

/** Repo grouping nests natural rows under same-project display parents; pinned rows keep lineage groups. */
export function getProjectTreeOccurrenceOptions(
  inputs: ProjectTreeInput & {
    groupBy: WorktreeGroupBy
    worktrees: readonly Worktree[]
    lineageById: Readonly<Record<string, WorktreeLineage>>
    worktreeMap: ReadonlyMap<string, Worktree>
    filterRepoIds: readonly string[]
    lineageParentIdentities?: SidebarLineageParentIdentities
  },
  folderRows: readonly Worktree[]
): {
  projectIdOf: (worktree: Worktree) => string
  naturalChildrenByParentIdentity?: ReadonlyMap<string, readonly Worktree[]>
  childGroupKeyOf?: (row: Worktree, section: { placement?: 'pinned' | 'natural' }) => string
} {
  const projectIdOf = (worktree: Worktree): string => worktree.repoId
  if (!inputs.projectParents || inputs.groupBy !== 'repo') {
    return { projectIdOf }
  }
  return {
    projectIdOf,
    naturalChildrenByParentIdentity: getSidebarLineageChildren(
      inputs.worktrees,
      inputs.lineageById,
      // Only rows that passed the filters: a matching parent must not bring filtered children back.
      new Map(inputs.worktrees.map((worktree) => [worktree.id, worktree])),
      inputs.filterRepoIds,
      inputs.lineageParentIdentities,
      folderRows,
      inputs.projectParents
    ),
    childGroupKeyOf: (row, section) =>
      section.placement === 'pinned'
        ? getWorktreeLineageGroupKey(row)
        : `project-tree:${getWorktreeHostIdentity(row)}`
  }
}
