import { deriveGeneratedTabTitle } from '../../../../../../shared/agent-status/presentation/agent-tab-title'
import { tabHasProtectedTitle } from '../../../../../../shared/agent-status/presentation/agent-generated-tab-title-rules'
import {
  parseLegacyNumericPaneKey,
  parsePaneKey
} from '../../../../../../shared/workspace-layout/stable-pane-id'
import type { Tab } from '../../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { TerminalTab } from '../../../../../../shared/workspace-layout/terminal-tab-types'
import type { AppState } from '../../../types'
import { replaceRecordEntries } from '../../../record-transitions/keyed-record-transitions'
import {
  adoptTerminalTabOwnerMetadataOnlyBuckets,
  getTerminalTabOwners
} from '../../ownership/terminal-tab-owner-index'
import { buildUpdatedPaneTitleAuthoritativeRevisions } from './renderer-owned-pane-title'

export type RuntimePaneTitleOptions = {
  alsoTabTitle?: boolean
  rawTitle?: string
  /** Set true only for renderer-inferred clears main did not observe via OSC. */
  syncRuntimeGraph?: boolean
}

export type TerminalTabTitleUpdate = {
  tabId: string
  title: string
  paneId?: number
  alsoTabTitle?: boolean
  rawTitle?: string
  syncRuntimeGraph?: boolean
}

export type GeneratedTabTitleUpdate = {
  paneKey: string
  prompt: string
  options?: { replaceExistingGeneratedTitle?: boolean }
}

/** `title: null` clears the tier - used when the setting is turned off. */
export type RollingAgentTitleUpdate = { tabId: string; title: string | null }

type TitleState = Pick<
  AppState,
  'activeWorktreeId' | 'settings' | 'sortEpoch' | 'tabsByWorktree' | 'unifiedTabsByWorktree'
>

type TitlePatch = Partial<Pick<AppState, 'sortEpoch' | 'tabsByWorktree' | 'unifiedTabsByWorktree'>>

type TitleUpdateResult = {
  patch: TitlePatch | null
  runtimeGraphChanged: boolean
}

type OwnerStage = {
  tabs: TerminalTab[]
  tabsChanged: boolean
  tabIndexesById: Map<string, number[]>
  unifiedTabs: Tab[]
  unifiedTabsChanged: boolean
  unifiedIndexByTabId: Map<string, number>
  unifiedIndexById: Map<string, number>
}

function getFallbackTabTitle(tab: TerminalTab): string {
  return (
    tab.customTitle?.trim() ||
    tab.quickCommandLabel?.trim() ||
    tab.defaultTitle?.trim() ||
    tab.title ||
    'Terminal 1'
  )
}

export function getTabIdFromPaneKey(paneKey: string): string | null {
  return parsePaneKey(paneKey)?.tabId ?? parseLegacyNumericPaneKey(paneKey)?.tabId ?? null
}

export type TitleState = Pick<
  AppState,
  | 'activeWorktreeId'
  | 'runtimePaneTitlesByTabId'
  | 'runtimePaneTitleAuthoritativeRevisionByTabId'
  | 'settings'
  | 'sortEpoch'
  | 'tabsByWorktree'
  | 'unifiedTabsByWorktree'
>

export type TitlePatch = Partial<
  Pick<
    AppState,
    | 'runtimePaneTitlesByTabId'
    | 'runtimePaneTitleAuthoritativeRevisionByTabId'
    | 'sortEpoch'
    | 'tabsByWorktree'
    | 'unifiedTabsByWorktree'
  >
>

export type LiveTitleUpdates = {
  paneTitles?: Map<string, Record<number, string> | undefined>
  terminalTitles?: Map<string, string | undefined>
  tabLabels?: Map<string, string | undefined>
}

export type TitleUpdateResult = {
  patch: TitlePatch | null
  runtimeGraphChanged: boolean
  liveUpdates?: LiveTitleUpdates | null
}

export type OwnerStage = {
  tabs: TerminalTab[]
  tabsChanged: boolean
  tabIndexesById: Map<string, number[]>
  unifiedTabs: Tab[]
  unifiedTabsChanged: boolean
  unifiedIndexByTabId: Map<string, number>
}

export function getOwnerStage(
  state: TitleState,
  stages: Map<string, OwnerStage>,
  worktreeId: string
): OwnerStage {
  const existing = stages.get(worktreeId)
  if (existing) {
    return existing
  }
  const tabs = state.tabsByWorktree[worktreeId] ?? []
  const unifiedTabs = state.unifiedTabsByWorktree[worktreeId] ?? []
  const tabIndexesById = new Map<string, number[]>()
  for (let index = 0; index < tabs.length; index += 1) {
    const tabId = tabs[index].id
    const indexes = tabIndexesById.get(tabId)
    if (indexes) {
      indexes.push(index)
    } else {
      tabIndexesById.set(tabId, [index])
    }
  }
  const unifiedIndexByTabId = new Map<string, number>()
  const unifiedIndexById = new Map<string, number>()
  for (let index = 0; index < unifiedTabs.length; index += 1) {
    const tab = unifiedTabs[index]
    unifiedIndexById.set(tab.id, index)
    if (tab.contentType === 'terminal' && !unifiedIndexByTabId.has(tab.entityId)) {
      unifiedIndexByTabId.set(tab.entityId, index)
    }
  }
  const stage: OwnerStage = {
    tabs,
    tabsChanged: false,
    tabIndexesById,
    unifiedTabs,
    unifiedTabsChanged: false,
    unifiedIndexByTabId,
    unifiedIndexById
  }
  stages.set(worktreeId, stage)
  return stage
}

export function updateStageTabs(
  stage: OwnerStage,
  indexes: readonly number[],
  update: (tab: TerminalTab) => TerminalTab
): void {
  if (!stage.tabsChanged) {
    stage.tabs = [...stage.tabs]
    stage.tabsChanged = true
  }
  for (const index of indexes) {
    stage.tabs[index] = update(stage.tabs[index])
  }
}

export function updateStageUnifiedLabel(
  stage: OwnerStage,
  tabId: string,
  key: 'generatedLabel' | 'label' | 'rollingLabel',
  value: string | null
): void {
  const index = stage.unifiedIndexByTabId.get(tabId)
  if (index === undefined || stage.unifiedTabs[index]?.[key] === value) {
    return
  }
  if (!stage.unifiedTabsChanged) {
    stage.unifiedTabs = [...stage.unifiedTabs]
    stage.unifiedTabsChanged = true
  }
  stage.unifiedTabs[index] = { ...stage.unifiedTabs[index], [key]: value }
}

function updateStageStructuredLabel(stage: OwnerStage, tabId: string, value: string | null): void {
  const index = stage.unifiedIndexById.get(tabId)
  if (index === undefined || stage.unifiedTabs[index]?.rollingLabel === value) {
    return
  }
  if (!stage.unifiedTabsChanged) {
    stage.unifiedTabs = [...stage.unifiedTabs]
    stage.unifiedTabsChanged = true
  }
  stage.unifiedTabs[index] = { ...stage.unifiedTabs[index], rollingLabel: value }
}

function finishTitleStages(
  state: TitleState,
  stages: Map<string, OwnerStage>,
  updates: readonly GeneratedTabTitleUpdate[]
): void {
  const ownerByTabId = getTerminalTabOwners(state.tabsByWorktree)
  for (const { paneKey, prompt, options } of updates) {
    const tabId = getTabIdFromPaneKey(paneKey)
    const ownerWorktreeId = tabId ? ownerByTabId.get(tabId) : undefined
    if (!tabId || !ownerWorktreeId || prompt.length === 0) {
      continue
    }
    const stage = getOwnerStage(state, stages, ownerWorktreeId)
    const tabIndexes = stage.tabIndexesById.get(tabId)
    const currentTab = tabIndexes ? stage.tabs[tabIndexes[0]] : undefined
    if (!currentTab || !tabIndexes || tabHasProtectedTitle(currentTab)) {
      continue
    }
    const existingGeneratedTitle = currentTab.generatedTitle?.trim()
    if (existingGeneratedTitle && options?.replaceExistingGeneratedTitle !== true) {
      continue
    }
    const generatedTitle = deriveGeneratedTabTitle(prompt)
    if (!generatedTitle || existingGeneratedTitle === generatedTitle) {
      continue
    }
    updateStageTabs(stage, tabIndexes, (tab) => ({ ...tab, generatedTitle }))
    updateStageUnifiedLabel(stage, tabId, 'generatedLabel', generatedTitle)
  }
}

export function finishTitleStages(
  state: TitleState,
  stages: Map<string, OwnerStage>,
  applyBuckets: (
    patch: TitlePatch,
    stageEntries: readonly [string, OwnerStage][],
    tabsChanged: boolean,
    unifiedTabsChanged: boolean
  ) => void,
  options: {
    stagedPaneTitlesByTabId?: Map<string, Record<number, string>> | null
    paneTitleAuthoritativeWritesByTabId?: Map<string, Map<number, boolean>> | null
    sortEpochIncrement?: number
    runtimeGraphChanged?: boolean
    liveUpdates?: LiveTitleUpdates | null
  } = {}
): TitleUpdateResult {
  const {
    stagedPaneTitlesByTabId = null,
    paneTitleAuthoritativeWritesByTabId = null,
    sortEpochIncrement = 0,
    liveUpdates = null
  } = options
  const tabsChanged = [...stages.values()].some((stage) => stage.tabsChanged)
  const unifiedTabsChanged = [...stages.values()].some((stage) => stage.unifiedTabsChanged)
  const paneTitlesChanged = stagedPaneTitlesByTabId !== null && stagedPaneTitlesByTabId.size > 0
  if (!tabsChanged && !unifiedTabsChanged && !paneTitlesChanged) {
    return {
      patch: null,
      runtimeGraphChanged: false,
      ...(liveUpdates ? { liveUpdates } : {})
    }
  }
  const patch: TitlePatch = {}
  const stageEntries = [...stages]
  if (paneTitlesChanged && stagedPaneTitlesByTabId) {
    const nextAuthoritativeRevisions = buildUpdatedPaneTitleAuthoritativeRevisions(
      state.runtimePaneTitleAuthoritativeRevisionByTabId,
      paneTitleAuthoritativeWritesByTabId
    )
    if (nextAuthoritativeRevisions) {
      patch.runtimePaneTitleAuthoritativeRevisionByTabId = nextAuthoritativeRevisions
    }
    patch.runtimePaneTitlesByTabId = replaceRecordEntries(
      state.runtimePaneTitlesByTabId,
      stagedPaneTitlesByTabId.entries()
    )
  }
  applyBuckets(patch, stageEntries, tabsChanged, unifiedTabsChanged)
  if (sortEpochIncrement > 0) {
    patch.sortEpoch = state.sortEpoch + sortEpochIncrement
  }
  if (patch.tabsByWorktree) {
    adoptTerminalTabOwnerMetadataOnlyBuckets(
      state.tabsByWorktree,
      patch.tabsByWorktree,
      stages.keys()
    )
  }
  return {
    patch,
    runtimeGraphChanged: options.runtimeGraphChanged ?? tabsChanged,
    ...(liveUpdates ? { liveUpdates } : {})
  }
}

export function applyRollingAgentTitleUpdates(
  state: TitleState,
  updates: readonly RollingAgentTitleUpdate[]
): TitleUpdateResult {
  const ownerByTabId = getTerminalTabOwners(state.tabsByWorktree)
  const structuredOwnerByTabId = new Map<string, string>()
  for (const [worktreeId, tabs] of Object.entries(state.unifiedTabsByWorktree)) {
    for (const tab of tabs) {
      if (tab.contentType === 'agent-session') {
        structuredOwnerByTabId.set(tab.id, worktreeId)
      }
    }
  }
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
  return finishTitleStages(state, stages)
}
