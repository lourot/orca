import type { AgentStatusEntry } from '../../../shared/agent-status/contracts/agent-status-types'
import {
  ROLLING_TITLE_MAX_TURNS,
  rollingTitleTurn,
  rollingTitleTurnWindow,
  type RollingAgentTitleArgs,
  type RollingAgentTitleResult,
  type RollingAgentTitleTurn
} from '../../../shared/rolling-agent-title'
import type { Tab } from '../../../shared/workspace-layout/tab-groups/tab-types'
import { splitWorktreeIdForFilesystem } from '../../../shared/worktree/id'
import { LOCAL_EXECUTION_HOST_ID } from '../../../shared/execution-host/execution-host'
import { resolveOwner } from '@/lib/workspace/ownership/resolve-owner'
import { getTerminalTabOwnerWorktreeId } from '@/store/terminals/ownership/terminal-tab-owner-index'
import { getTabIdFromPaneKey } from '@/store/terminals/pty/terminal-pty-identities'
import type { AppState } from '@/store/types'
import { getAgentRowPrimaryText } from '../../../shared/agent-status/presentation/agent-row-primary-text'

/** One generation per tab per window; a turn inside it is titled when the window ends. */
export const ROLLING_TITLE_MIN_INTERVAL_MS = 2 * 60_000

/** Everything this module reads, so the store surface it depends on is explicit. */
export type RollingAgentTitleSyncState = Pick<
  AppState,
  | 'settings'
  | 'agentStatusByPaneKey'
  | 'tabsByWorktree'
  | 'unifiedTabsByWorktree'
  | 'setRollingAgentTitles'
>

type RollingAgentTitleSyncDependencies = {
  getState: () => RollingAgentTitleSyncState
  subscribe: (
    listener: (state: RollingAgentTitleSyncState, previous: RollingAgentTitleSyncState) => void
  ) => () => void
  generateTitle: (args: RollingAgentTitleArgs) => Promise<RollingAgentTitleResult>
  now?: () => number
  /** Runs `fn` after `ms`; returns a canceller. */
  schedule?: (fn: () => void, ms: number) => () => void
}

function scheduleWithTimeout(fn: () => void, ms: number): () => void {
  const timer = setTimeout(fn, ms)
  return () => clearTimeout(timer)
}

type TurnCandidate = { tabId: string; entry: AgentStatusEntry }

/** A `done` that ends a real turn, not a session boundary, and is new since `previous`. */
function isFreshCompletedTurn(
  entry: AgentStatusEntry,
  previous: AgentStatusEntry | undefined
): boolean {
  if (entry.state !== 'done' || entry.sessionBoundary === true) {
    return false
  }
  return previous?.state !== 'done' || previous.stateStartedAt !== entry.stateStartedAt
}

/** Prompts of the pane's earlier states, oldest first, as row text (dispatch preambles folded). */
function historyPrompts(entry: AgentStatusEntry): string[] {
  return entry.stateHistory.map((history) =>
    getAgentRowPrimaryText({ prompt: history.prompt, orchestration: entry.orchestration })
  )
}

function findRollingTitleTab(
  state: RollingAgentTitleSyncState,
  tabId: string
): { worktreeId: string; hasManualTitle: boolean; sessionTitle?: string } | null {
  const worktreeId = getTerminalTabOwnerWorktreeId(state.tabsByWorktree, tabId)
  if (worktreeId) {
    const tab = state.tabsByWorktree[worktreeId]?.find((candidate) => candidate.id === tabId)
    if (tab) {
      return {
        worktreeId,
        hasManualTitle: Boolean(tab.customTitle?.trim() || tab.quickCommandLabel?.trim()),
        sessionTitle: tab.aiVaultTitle?.title
      }
    }
  }

  for (const [unifiedWorktreeId, tabs] of Object.entries(state.unifiedTabsByWorktree)) {
    const tab = tabs.find(
      (candidate: Tab) => candidate.contentType === 'agent-session' && candidate.id === tabId
    )
    if (tab) {
      return {
        worktreeId: unifiedWorktreeId,
        hasManualTitle: Boolean(tab.customLabel?.trim() || tab.quickCommandLabel?.trim()),
        sessionTitle: tab.aiVaultTitle?.title
      }
    }
  }

  return null
}

/**
 * Regenerates an agent tab's title from its opening request and recent turns, so
 * the sidebar row and the tab strip say what the session is doing now rather than
 * what it was first asked. Dependencies are injected so this unit-tests without React.
 */
export function startRollingAgentTitleSync(
  dependencies: RollingAgentTitleSyncDependencies
): () => void {
  const now = dependencies.now ?? Date.now
  const schedule = dependencies.schedule ?? scheduleWithTimeout
  const lastAttemptAtByTabId = new Map<string, number>()
  const inFlightTabIds = new Set<string>()
  // Why: a turn inside the throttle window is deferred, not dropped, so a burst
  // ends titled by its last turn. Latest wins; one timer per tab.
  const pendingByTabId = new Map<string, TurnCandidate>()
  const cancelTimerByTabId = new Map<string, () => void>()
  // Why: status entries keep only the latest reply, so earlier replies survive only here.
  const turnsByTabId = new Map<string, RollingAgentTitleTurn[]>()
  const openingByTabId = new Map<string, string>()
  let stopped = false

  const recordTurn = (candidate: TurnCandidate): void => {
    const turn = rollingTitleTurn(
      getAgentRowPrimaryText(candidate.entry),
      candidate.entry.lastCompletedAssistantMessage
    )
    if (!turn) {
      return
    }
    if (!openingByTabId.has(candidate.tabId)) {
      const oldest = rollingTitleTurn(historyPrompts(candidate.entry).find((p) => p.trim()))
      openingByTabId.set(candidate.tabId, oldest?.prompt ?? turn.prompt)
    }
    const turns = [...(turnsByTabId.get(candidate.tabId) ?? []), turn]
    turnsByTabId.set(candidate.tabId, turns.slice(-ROLLING_TITLE_MAX_TURNS))
  }

  const forgetTurns = (tabId?: string): void => {
    if (tabId === undefined) {
      turnsByTabId.clear()
      openingByTabId.clear()
      return
    }
    turnsByTabId.delete(tabId)
    openingByTabId.delete(tabId)
  }

  const isThrottled = (tabId: string): boolean => {
    const lastAttemptAt = lastAttemptAtByTabId.get(tabId)
    return (
      inFlightTabIds.has(tabId) ||
      (lastAttemptAt !== undefined && now() - lastAttemptAt < ROLLING_TITLE_MIN_INTERVAL_MS)
    )
  }

  const cancelDeferred = (tabId: string): void => {
    cancelTimerByTabId.get(tabId)?.()
    cancelTimerByTabId.delete(tabId)
    pendingByTabId.delete(tabId)
  }

  const cancelAllDeferred = (): void => {
    for (const tabId of [...pendingByTabId.keys(), ...cancelTimerByTabId.keys()]) {
      cancelDeferred(tabId)
    }
  }

  /** Arms the tab's timer for the end of its window; an in-flight run picks up instead. */
  const scheduleDeferred = (tabId: string): void => {
    if (cancelTimerByTabId.has(tabId) || inFlightTabIds.has(tabId)) {
      return
    }
    const lastAttemptAt = lastAttemptAtByTabId.get(tabId) ?? now()
    const delay = Math.max(0, lastAttemptAt + ROLLING_TITLE_MIN_INTERVAL_MS - now())
    cancelTimerByTabId.set(
      tabId,
      schedule(() => {
        cancelTimerByTabId.delete(tabId)
        runPending(tabId)
      }, delay)
    )
  }

  const runPending = (tabId: string): void => {
    const pending = pendingByTabId.get(tabId)
    if (stopped || !pending) {
      return
    }
    if (isThrottled(tabId)) {
      scheduleDeferred(tabId)
      return
    }
    pendingByTabId.delete(tabId)
    void runCandidate(pending)
  }

  const clearAllTitles = (): void => {
    const state = dependencies.getState()
    const updates = [
      ...Object.values(state.tabsByWorktree)
        .flat()
        .filter((tab) => tab.rollingTitle)
        .map((tab) => ({ tabId: tab.id, title: null })),
      ...Object.values(state.unifiedTabsByWorktree)
        .flat()
        .filter((tab) => tab.contentType === 'agent-session' && tab.rollingLabel)
        .map((tab) => ({ tabId: tab.id, title: null }))
    ]
    if (updates.length > 0) {
      state.setRollingAgentTitles(updates)
    }
  }

  const runCandidate = async (candidate: TurnCandidate): Promise<void> => {
    const state = dependencies.getState()
    const tab = findRollingTitleTab(state, candidate.tabId)
    if (!tab) {
      forgetTurns(candidate.tabId)
      return
    }
    if (tab.hasManualTitle) {
      return
    }
    // Generation spawns its agent through this desktop's window.api, so only local workspaces qualify.
    const owner = resolveOwner(state, { workspaceId: tab.worktreeId })
    if (
      candidate.entry.connectionId ||
      (owner.kind === 'resolved' &&
        (owner.owner.endpoint.kind !== 'self' || owner.owner.at !== LOCAL_EXECUTION_HOST_ID))
    ) {
      return
    }
    const parsed = splitWorktreeIdForFilesystem(tab.worktreeId)
    const turns = rollingTitleTurnWindow(
      turnsByTabId.get(candidate.tabId) ?? [],
      historyPrompts(candidate.entry)
    )
    if (!parsed?.worktreePath || turns.length === 0) {
      return
    }
    const openingRequest = tab.sessionTitle?.trim() || openingByTabId.get(candidate.tabId)
    // Recorded BEFORE the await so a failure throttles too - otherwise a broken
    // agent config would re-spawn the CLI on every turn.
    lastAttemptAtByTabId.set(candidate.tabId, now())
    inFlightTabIds.add(candidate.tabId)
    try {
      const result = await dependencies.generateTitle({
        worktreePath: parsed.worktreePath,
        ...(openingRequest ? { openingRequest } : {}),
        turns
      })
      if (stopped || !result.success) {
        return
      }
      // Generation can outlive a rename or a tab close.
      const latest = dependencies.getState()
      const stillWritable = findRollingTitleTab(latest, candidate.tabId)
      if (stillWritable && !stillWritable.hasManualTitle) {
        latest.setRollingAgentTitles([{ tabId: candidate.tabId, title: result.title }])
      }
    } catch (error) {
      // ipcRenderer.invoke REJECTS for an unregistered channel (stale main
      // bundle) or a throwing handler, so this is not just the failure result
      // path. A title is a convenience: log and drop it. The throttle stamp is
      // already set, so a persistent rejection cannot spin.
      console.warn('[rolling-agent-title] generation failed', error)
    } finally {
      inFlightTabIds.delete(candidate.tabId)
      runPending(candidate.tabId)
    }
  }

  const unsubscribe = dependencies.subscribe((state, previous) => {
    if (
      previous.settings?.tabRollingAgentTitle === true &&
      state.settings?.tabRollingAgentTitle !== true
    ) {
      cancelAllDeferred()
      forgetTurns()
      clearAllTitles()
    }
  })

  // Both root states share live pane rows. Only the transition retains the previous entry.
  const { projection } = dependencies.getState().agentStatusByPaneKey
  const stopTransitions = projection.subscribeTransitions((changes) => {
    if (stopped || dependencies.getState().settings?.tabRollingAgentTitle !== true) {
      return
    }
    for (const { paneKey, current, previous } of changes) {
      if (!current || !isFreshCompletedTurn(current, previous)) {
        continue
      }
      const tabId = current.tabId ?? getTabIdFromPaneKey(paneKey)
      if (!tabId) {
        continue
      }
      const candidate = { tabId, entry: current }
      recordTurn(candidate)
      if (isThrottled(tabId)) {
        pendingByTabId.set(tabId, candidate)
        scheduleDeferred(tabId)
        continue
      }
      cancelDeferred(tabId)
      void runCandidate(candidate)
    }
  })

  return () => {
    stopped = true
    stopTransitions()
    cancelAllDeferred()
    forgetTurns()
    unsubscribe()
  }
}
