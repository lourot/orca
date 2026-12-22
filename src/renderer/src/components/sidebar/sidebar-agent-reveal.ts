import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { getFolderWorkspaceWorktree } from '../../../../shared/folder-workspaces/folder-workspace-worktree'
import { getFolderWorkspaceHostId } from '../../../../shared/sidebar-list/hosts/folder-workspace-host-id'
import {
  composeWorktreeHostIdentity,
  getWorktreeHostIdentity,
  type HostScopedWorktreeKey
} from '../../../../shared/worktree/host-qualified-identity'
import { getSettingsFocusedExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { HostSectionRow } from '../../../../shared/sidebar-list/hosts/host-section-rows'
import { getWorktreeCardDetails } from '../../../../shared/worktree/row-display/card-properties'
import { buildAgentRowLineageTree } from '../dashboard/rows/agent-row-lineage-model'
import type { DashboardAgentRow } from '../dashboard/rows/dashboard-agent-row'
import { partitionIdleChildAgents } from './workspace-card/activity/worktree-card-idle-child-agents'
import {
  expandWorktreeAgentLists,
  readWorktreeAgentExpansionState,
  worktreeAgentExpansionKey,
  type WorktreeAgentExpansionState
} from './workspace-card/activity/worktree-card-agents-expansion-state'
import { clearSidebarFilters } from './worktree-list/controls/sidebar-filter-actions'
import {
  createSidebarAgentRevealSelector,
  type SidebarAgentRevealTargets
} from './sidebar-agent-reveal-targets'

/** Required disclosures use the same lineage and idle grouping as agent cards. */
export function agentRevealExpansions(
  agents: readonly DashboardAgentRow[],
  compact: boolean
): WorktreeAgentExpansionState {
  const tree = buildAgentRowLineageTree(agents)
  return {
    compactRootListExpanded: compact && tree.rootRows.length > 1,
    expandedLineageParents: new Set(tree.childrenByParentPaneKey.keys()),
    expandedIdleChildGroups: new Set(
      [...tree.childrenByParentPaneKey]
        .filter(([, children]) => partitionIdleChildAgents(children).idleChildren.length > 0)
        .map(([key]) => key)
    )
  }
}

/** Whether the action can reveal an agent, rather than merely changing irrelevant filters. */
export function sidebarHasHiddenAgents(
  state: AppState,
  targets: SidebarAgentRevealTargets,
  visibleRows: readonly HostSectionRow[]
): boolean {
  const details = getWorktreeCardDetails(state.worktreeCardProperties, {
    compactWorktreeCards: state.settings?.compactWorktreeCards === true,
    newCardStyle: state.settings?.experimentalNewWorktreeCardStyle === true
  })
  const identities = new Set(
    visibleRows.flatMap((row) =>
      row.type === 'item'
        ? [getWorktreeHostIdentity(row.worktree)]
        : row.type === 'folder-workspace'
          ? [
              composeWorktreeHostIdentity(
                getFolderWorkspaceHostId(
                  row.folderWorkspace,
                  row.projectGroup,
                  getSettingsFocusedExecutionHostId(state.settings)
                ),
                getFolderWorkspaceWorktree(row.folderWorkspace).id
              )
            ]
          : []
    )
  )
  return targets.workspaces.some(({ worktree, agents }) => {
    if (!details.inlineAgents || !identities.has(getWorktreeHostIdentity(worktree))) {
      return true
    }
    const requested = agentRevealExpansions(agents, state.agentActivityDisplayMode === 'compact')
    const current = readWorktreeAgentExpansionState(worktree.id, worktree.hostId)
    const picking = state.agentSendPopoverTargetMode !== null
    return (
      (!picking && requested.compactRootListExpanded && !current.compactRootListExpanded) ||
      (!picking &&
        [...requested.expandedLineageParents].some(
          (key) => !current.expandedLineageParents.has(key)
        )) ||
      (!picking &&
        [...requested.expandedIdleChildGroups].some(
          (key) => !current.expandedIdleChildGroups.has(key)
        ))
    )
  })
}

/** Reveal from a fresh snapshot; never activate or resume an agent. */
export function revealSidebarAgents(): void {
  const state = useAppStore.getState()
  const targets = createSidebarAgentRevealSelector()(state)
  if (targets.workspaces.length === 0) {
    return
  }
  clearSidebarFilters(state, state)
  if (state.settings?.compactWorktreeCards && !state.settings.experimentalNewWorktreeCardStyle) {
    void state.updateSettings({ compactWorktreeCards: false })
  }
  if (!state.worktreeCardProperties.includes('inline-agents')) {
    state.setWorktreeCardProperties([...state.worktreeCardProperties, 'inline-agents'])
  }
  const current = useAppStore.getState()
  const collapsed = new Set(
    [...current.collapsedGroups].filter((key) => !targets.collapsedKeysToRemove.has(key))
  )
  if (collapsed.size !== current.collapsedGroups.size) {
    current.setCollapsedGroups(collapsed)
  }
  const expansions = new Map<HostScopedWorktreeKey, WorktreeAgentExpansionState>()
  for (const { worktree, agents } of targets.workspaces) {
    const requested = agentRevealExpansions(agents, state.agentActivityDisplayMode === 'compact')
    const key = worktreeAgentExpansionKey(worktree.id, worktree.hostId)
    const previous = expansions.get(key)
    expansions.set(
      key,
      previous
        ? {
            compactRootListExpanded:
              previous.compactRootListExpanded || requested.compactRootListExpanded,
            expandedLineageParents: new Set([
              ...previous.expandedLineageParents,
              ...requested.expandedLineageParents
            ]),
            expandedIdleChildGroups: new Set([
              ...previous.expandedIdleChildGroups,
              ...requested.expandedIdleChildGroups
            ])
          }
        : requested
    )
  }
  expandWorktreeAgentLists(expansions)
}
