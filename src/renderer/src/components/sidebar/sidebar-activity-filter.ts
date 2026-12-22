import { sidebarActivityIdentity } from './sidebar-activity-identity'
export { sidebarActivityIdentity } from './sidebar-activity-identity'
import { shallow } from 'zustand/shallow'
import type { AppState } from '@/store/types'
import { getIndexedRepoMap } from '@/store/repos/repository-catalog-index'
import { buildActivityEvents } from '../activity/events/activity-event-builder'
import { createActivityEventBuildCache } from '../activity/events/activity-event-build-cache'
import {
  activityEventsArgsFromStoreData,
  selectAllAgentPaneThreadStoreData
} from '../activity/threads/use-agent-pane-thread-store-data'
import { getSettingsFocusedExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { composeWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import { getActiveSidebarWorkspaceId } from '../../../../shared/workspace/identity/workspace-scope'
import type { Worktree } from '../../../../shared/worktree/types'
import type { StructuredChatTabNames } from '@/runtime/native-chat/naming/structured-chat-tab-name'

const EMPTY_CHAT_NAMES: StructuredChatTabNames = new Map()

/** Reuse Activity's attribution, freshness and read receipts without its list layout or scope. */
export function createSidebarActivityFilterSelector(): (
  state: AppState
) => ReadonlySet<string> | null {
  let inputs: readonly unknown[] = []
  let storeData: ReturnType<typeof selectAllAgentPaneThreadStoreData> | null = null
  let result: ReadonlySet<string> | null = null
  let retainedSelection: string | null = null
  const cache = createActivityEventBuildCache()
  return (state) => {
    if (!state.workspaceActivityOnly) {
      inputs = []
      storeData = null
      result = null
      retainedSelection = null
      return null
    }
    const selected = selectAllAgentPaneThreadStoreData(state)
    storeData = storeData && shallow(storeData, selected) ? storeData : selected
    const defaultHostId = getSettingsFocusedExecutionHostId(state.settings)
    const nextInputs = [
      storeData,
      state.agentStatusEpoch,
      state.activeWorkspaceKey,
      state.activeWorktreeId,
      state.activeWorkspaceExecutionHostId,
      defaultHostId
    ]
    if (shallow(inputs, nextInputs)) {
      return result
    }
    inputs = nextInputs
    const { events, liveAgentByPaneKey } = buildActivityEvents(
      activityEventsArgsFromStoreData(storeData, EMPTY_CHAT_NAMES, Date.now()),
      cache
    )
    const keys = new Set<string>()
    for (const activity of [
      ...Object.values(liveAgentByPaneKey),
      ...events.filter((event) => event.unread && event.state !== 'working')
    ]) {
      keys.add(
        sidebarActivityIdentity(activity.worktree, activity.repo ?? undefined, defaultHostId)
      )
    }
    const selectedId = getActiveSidebarWorkspaceId(state.activeWorkspaceKey, state.activeWorktreeId)
    const selectedKey = selectedId
      ? composeWorktreeHostIdentity(
          state.activeWorkspaceExecutionHostId ?? defaultHostId,
          selectedId
        )
      : null
    retainedSelection =
      selectedKey &&
      (keys.has(selectedKey) || result?.has(selectedKey) || retainedSelection === selectedKey)
        ? selectedKey
        : null
    if (retainedSelection) {
      keys.add(retainedSelection)
    }
    if (!result || !shallow(result, keys)) {
      result = keys
    }
    return result
  }
}

export const selectSidebarActivityWorkspaceKeys = createSidebarActivityFilterSelector()

/** Explicit reveals may lift activity scope without affecting ordinary workspace navigation. */
export function revealWorktreeInActivityFilter(state: AppState, worktree: Worktree): void {
  const keys = selectSidebarActivityWorkspaceKeys(state)
  if (
    keys &&
    !keys.has(
      sidebarActivityIdentity(
        worktree,
        getIndexedRepoMap(state.repos).get(worktree.repoId),
        getSettingsFocusedExecutionHostId(state.settings)
      )
    )
  ) {
    state.setWorkspaceActivityOnly(false)
  }
}
