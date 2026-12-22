import { getTerminalTabOwners } from '../../ownership/terminal-tab-owner-index'
import {
  finishTitleStages,
  getOwnerStage,
  updateStageStructuredLabel,
  updateStageTabs,
  updateStageUnifiedLabel,
  type OwnerStage,
  type RollingAgentTitleUpdate,
  type TitleState,
  type TitleUpdateResult
} from './terminal-tab-title-stage'
import { applyStagedTabBuckets } from './terminal-tab-title-batch'

/** Applies rolling agent titles to terminal tabs and structured agent-session tabs; manual names win. */
export function applyRollingAgentTitleUpdates(
  state: TitleState,
  updates: readonly RollingAgentTitleUpdate[]
): TitleUpdateResult {
  const ownerByTabId = getTerminalTabOwners(state.tabsByWorktree)
  const structuredOwnerByTabId = new Map(
    Object.entries(state.unifiedTabsByWorktree).flatMap(([worktreeId, tabs]) =>
      tabs
        .filter((tab) => tab.contentType === 'agent-session')
        .map((tab): [string, string] => [tab.id, worktreeId])
    )
  )
  const stages = new Map<string, OwnerStage>()
  for (const { tabId, title } of updates) {
    const ownerWorktreeId = ownerByTabId.get(tabId) ?? structuredOwnerByTabId.get(tabId)
    if (!ownerWorktreeId) {
      continue
    }
    const stage = getOwnerStage(state, stages, ownerWorktreeId)
    const tabIndexes = stage.tabIndexesById.get(tabId)
    const currentTab = tabIndexes ? stage.tabs[tabIndexes[0]] : undefined
    const nextTitle = title?.trim() || null
    // Clearing always applies; only writes are gated, so turning the setting
    // off can retire titles it previously wrote.
    if (nextTitle && state.settings?.tabRollingAgentTitle !== true) {
      continue
    }
    if (currentTab && tabIndexes) {
      if (nextTitle && (currentTab.customTitle?.trim() || currentTab.quickCommandLabel?.trim())) {
        continue
      }
      if ((currentTab.rollingTitle ?? null) === nextTitle) {
        continue
      }
      updateStageTabs(stage, tabIndexes, (tab) => ({ ...tab, rollingTitle: nextTitle }))
      updateStageUnifiedLabel(stage, tabId, 'rollingLabel', nextTitle)
      continue
    }
    const currentStructuredTab = stage.unifiedTabs[stage.unifiedIndexById.get(tabId) ?? -1]
    if (
      !currentStructuredTab ||
      currentStructuredTab.contentType !== 'agent-session' ||
      (nextTitle &&
        (currentStructuredTab.customLabel?.trim() ||
          currentStructuredTab.quickCommandLabel?.trim())) ||
      (currentStructuredTab.rollingLabel ?? null) === nextTitle
    ) {
      continue
    }
    updateStageStructuredLabel(stage, tabId, nextTitle)
  }
  return finishTitleStages(state, stages, (patch, entries, tabsChanged, unifiedChanged) =>
    applyStagedTabBuckets(state, patch, entries, tabsChanged, unifiedChanged)
  )
}
