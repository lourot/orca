import { shallow } from 'zustand/shallow'
import type { AppState } from '@/store/types'
import { getRepoMapFromState, getWorktreeMapFromState } from '@/store/selectors'
import { selectVisibleAgentOrchestration } from '@/runtime/visible-agent-orchestration'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo,
  selectDetectedWorktreesByRepo
} from '@/store/workspace-record-selectors'
import {
  buildActivityEvents,
  createActivityEventBuildCache
} from '../activity/activity-event-builder'
import { projectActivityTabs } from '../activity/activity-tab-projection'
import {
  getSettingsFocusedExecutionHostId,
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host'
import { composeWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import { getActiveSidebarWorkspaceId } from '../../../../shared/workspace-scope'
import type { Repo } from '../../../../shared/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'
import type { StructuredChatTabNames } from '@/runtime/structured-chat-tab-name'

const EMPTY_CHAT_NAMES: StructuredChatTabNames = new Map()

/** Resolve legacy hostless records the same way as the sidebar's host scope. */
export function sidebarActivityIdentity(
  worktree: Worktree,
  repo: Repo | undefined,
  defaultHostId: ExecutionHostId
): string {
  return composeWorktreeHostIdentity(
    getWorktreeExecutionHostId(worktree, repo, defaultHostId),
    worktree.id
  )
}

/** Reuse Activity's attribution, freshness and read receipts without its list layout or scope. */
export function createSidebarActivityFilterSelector(): (
  state: AppState
) => ReadonlySet<string> | null {
  let inputs: readonly unknown[] = []
  let result: ReadonlySet<string> | null = null
  let retainedSelection: string | null = null
  const cache = createActivityEventBuildCache()
  let activityTabs: ReturnType<typeof projectActivityTabs> | null = null
  return (state) => {
    if (!state.workspaceActivityOnly) {
      inputs = []
      result = null
      retainedSelection = null
      return null
    }
    activityTabs = projectActivityTabs(state.unifiedTabsByWorktree, activityTabs)
    const orchestration = selectVisibleAgentOrchestration(state)
    const defaultHostId = getSettingsFocusedExecutionHostId(state.settings)
    const nextInputs = [
      state.agentStatusByPaneKey,
      state.retainedAgentsByPaneKey,
      state.migrationUnsupportedByPtyId,
      state.acknowledgedAgentsByPaneKey,
      state.activityClearedAtByPaneKey,
      state.agentStatusEpoch,
      state.tabsByWorktree,
      activityTabs,
      orchestration,
      state.repos,
      selectWorktreesByRepo(state),
      selectFolderWorkspaces(state),
      selectDetectedWorktreesByRepo(state),
      state.activeWorkspaceKey,
      state.activeWorktreeId,
      state.activeWorkspaceExecutionHostId,
      defaultHostId
    ]
    if (shallow(inputs, nextInputs)) {
      return result
    }
    inputs = nextInputs
    const repoMap = getRepoMapFromState(state)
    const { events, liveAgentByPaneKey } = buildActivityEvents(
      {
        chatNames: EMPTY_CHAT_NAMES,
        agentStatusByPaneKey: state.agentStatusByPaneKey,
        runtimeAgentOrchestrationByPaneKey: orchestration,
        retainedAgentsByPaneKey: state.retainedAgentsByPaneKey,
        migrationUnsupportedByPtyId: state.migrationUnsupportedByPtyId,
        tabsByWorktree: state.tabsByWorktree,
        unifiedTabsByWorktree: activityTabs,
        worktreeMap: getWorktreeMapFromState(state),
        repoMap,
        repos: state.repos,
        resolveWorktree: state.getKnownWorktreeById,
        acknowledgedAgentsByPaneKey: state.acknowledgedAgentsByPaneKey,
        activityClearedAtByPaneKey: state.activityClearedAtByPaneKey,
        now: Date.now()
      },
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
        getRepoMapFromState(state).get(worktree.repoId),
        getSettingsFocusedExecutionHostId(state.settings)
      )
    )
  ) {
    state.setWorkspaceActivityOnly(false)
  }
}
