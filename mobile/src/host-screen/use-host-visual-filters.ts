import { useMemo, useState } from 'react'
import type { ExecutionHostId } from '../../../src/shared/execution-host/execution-host'
import { getMobileWorkspaceLineageGroupKey } from '../worktree/agent-lineage/mobile-workspace-lineage'
import type {
  Section,
  WorkspaceListItem,
  Worktree
} from '../worktree/workspace-list/workspace-list-types'
import {
  filterMobileSections,
  noVisualFilters,
  type MobileVisualFilters
} from '../worktree/workspace-list/workspace-visual-filters'

type ListSections = { rawSections: Section[]; collapsedGroups: Set<string> }
type CollapseSettings = {
  toggleCollapsed: (key: string) => void
  toggleWorktreeLineage: (item: WorkspaceListItem) => void
}

/** Phone-only color and live-agent filters. They reset per host and expand every group while set,
 *  so a match is never hidden in a collapsed one; collapsing then only lasts while they stay set. */
export function useHostVisualFilters<View extends { collapsedGroups: readonly string[] }>({
  hostId,
  connected,
  view
}: {
  hostId: string | undefined
  connected: boolean
  view: View
}) {
  const [selection, setSelection] = useState({ hostId, filters: noVisualFilters })
  if (selection.hostId !== hostId) {
    setSelection({ hostId, filters: noVisualFilters })
  }
  const [temporaryCollapse, setTemporaryCollapse] = useState<string[]>([])
  const visualFilters = selection.hostId === hostId ? selection.filters : noVisualFilters
  const setVisualFilters = (filters: MobileVisualFilters) => {
    setTemporaryCollapse([])
    setSelection({ hostId, filters })
  }
  // Live activity needs a live read; offline rows carry no agent state to match.
  const activeAgents = connected && visualFilters.activeAgents
  const visualFilterCount =
    Number(visualFilters.coloredProjects) + Number(activeAgents) + visualFilters.colors.length
  const expandedView = useMemo(
    () => (visualFilterCount ? { ...view, collapsedGroups: temporaryCollapse } : view),
    [view, visualFilterCount, temporaryCollapse]
  )
  const toggleTemporary = (key: string) =>
    setTemporaryCollapse((previous) =>
      previous.includes(key) ? previous.filter((value) => value !== key) : [...previous, key]
    )

  const narrow = <Result extends ListSections>(
    base: Result,
    rows: Worktree[],
    hosts: ReadonlyMap<string, ExecutionHostId>
  ): Result => {
    if (!visualFilterCount) {
      return base
    }
    const sections = filterMobileSections(
      base.rawSections,
      rows,
      { ...visualFilters, activeAgents },
      hosts
    )
    return {
      ...base,
      sections: sections.map((section) =>
        base.collapsedGroups.has(section.collapseKey ?? section.key)
          ? { ...section, data: [] }
          : section
      ),
      rawSections: sections
    }
  }

  const withTemporaryCollapse = <Settings extends CollapseSettings>(settings: Settings): Settings =>
    visualFilterCount
      ? {
          ...settings,
          toggleCollapsed: toggleTemporary,
          toggleWorktreeLineage: ({ row, view: rowView }: WorkspaceListItem) =>
            toggleTemporary(rowView.lineageGroupKey ?? getMobileWorkspaceLineageGroupKey(row))
        }
      : settings

  return {
    visualFilters,
    setVisualFilters,
    clearVisualFilters: () => setVisualFilters(noVisualFilters),
    visualFilterCount,
    expandedView,
    narrow,
    withTemporaryCollapse
  }
}
