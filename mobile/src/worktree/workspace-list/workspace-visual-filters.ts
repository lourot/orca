import { buildColoredProjectPredicate } from '../../../../src/shared/colored-project-predicate'
import type { ExecutionHostId } from '../../../../src/shared/execution-host/execution-host'
import { normalizeWorkspaceColorTag } from '../../../../src/shared/workspace-color-tag'
import { resolveWorktreeHostId } from '../row-presentation/worktree-host-context-labels'
import { getWorktreeDotStatus, hasWorktreeAgentState } from './workspace-list-ordering'
import type { Section, Worktree } from './workspace-list-types'

export type MobileVisualFilters = {
  coloredProjects: boolean
  colors: readonly string[]
  activeAgents: boolean
}
export const noVisualFilters: MobileVisualFilters = {
  coloredProjects: false,
  colors: [],
  activeAgents: false
}

/** Qualify against the whole catalog but retain the ancestors of matching occurrences. */
export function filterMobileSections(
  sections: Section[],
  rows: Worktree[],
  filters: MobileVisualFilters,
  hosts: ReadonlyMap<string, ExecutionHostId>
): Section[] {
  const colored = filters.coloredProjects
    ? buildColoredProjectPredicate(rows, (row) =>
        JSON.stringify([
          resolveWorktreeHostId(row, hosts),
          row.workspaceKind ?? 'git',
          row.repoId || row.worktreeId
        ])
      )
    : undefined
  const selected = new Set(filters.colors)
  return sections.flatMap((section) => {
    const ancestors: number[] = []
    const keep = new Set<number>()
    section.data.forEach(({ row, view }, index) => {
      const depth = view.lineageDepth ?? 0
      ancestors.length = Math.min(depth, ancestors.length)
      if (
        (!colored || colored(row)) &&
        (!selected.size || selected.has(normalizeWorkspaceColorTag(row.colorTag) ?? '')) &&
        (!filters.activeAgents ||
          (hasWorktreeAgentState(row) &&
            !view.hostContextHealthLabel &&
            getWorktreeDotStatus(row) !== 'inactive' &&
            getWorktreeDotStatus(row) !== 'active'))
      ) {
        for (const parent of ancestors) {
          keep.add(parent)
        }
        keep.add(index)
      }
      ancestors.push(index)
    })
    const data = section.data.filter((_, index) => keep.has(index))
    return data.length || section.pendingCreations?.length
      ? [{ ...section, data, count: data.length }]
      : []
  })
}
