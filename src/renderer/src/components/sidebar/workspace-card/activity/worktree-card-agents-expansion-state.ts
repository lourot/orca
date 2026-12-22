import { useCallback, useSyncExternalStore } from 'react'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import {
  composeWorktreeHostIdentity,
  getWorktreeIdFromHostIdentity,
  type HostScopedWorktreeKey
} from '../../../../../../shared/worktree/host-qualified-identity'

export type WorktreeAgentExpansionState = {
  // Child lists start collapsed so spawning subagents cannot grow the card and shift the sidebar.
  expandedLineageParents: ReadonlySet<string>
  expandedIdleChildGroups: ReadonlySet<string>
  compactRootListExpanded: boolean
}

const EMPTY_PANE_KEYS: ReadonlySet<string> = new Set()

const DEFAULT_EXPANSION_STATE: WorktreeAgentExpansionState = {
  expandedLineageParents: EMPTY_PANE_KEYS,
  expandedIdleChildGroups: EMPTY_PANE_KEYS,
  compactRootListExpanded: false
}

// Retain disclosures across virtualizer/lineage remounts in a bounded renderer-session cache; reload resets them.
export const MAX_PERSISTED_WORKTREE_AGENT_EXPANSIONS = 512
const expansionByKey = new Map<HostScopedWorktreeKey, WorktreeAgentExpansionState>()
// Cards opened by Reveal all agents, until the user toggles them or they leave the catalog.
let bulkRevealedKeys = new Set<HostScopedWorktreeKey>()
const allExpansionListeners = new Set<() => void>()
let expansionRevision = 0

/**
 * Local and remote copies of a workspace share its id, so disclosure is keyed per host. Unstamped
 * rows default to local, the same default the card's title status and slot targets use.
 */
function expansionKey(
  worktreeId: string,
  executionHostId: ExecutionHostId | undefined
): HostScopedWorktreeKey {
  return composeWorktreeHostIdentity(executionHostId ?? 'local', worktreeId)
}

/** The cache key of one host copy's agent disclosures. */
export function worktreeAgentExpansionKey(
  worktreeId: string,
  executionHostId: ExecutionHostId | undefined
): HostScopedWorktreeKey {
  return expansionKey(worktreeId, executionHostId)
}

function trimPersistedExpansions(): void {
  // A bulk reveal must survive even when its targets exceed the ordinary LRU limit.
  const ordinaryKeys = [...expansionByKey.keys()].filter((key) => !bulkRevealedKeys.has(key))
  for (const key of ordinaryKeys.slice(0, -MAX_PERSISTED_WORKTREE_AGENT_EXPANSIONS)) {
    expansionByKey.delete(key)
    notifyExpansion(key)
  }
}

/** Observe disclosure changes, including changes to virtualized cards. */
export function subscribeWorktreeAgentExpansions(listener: () => void): () => void {
  allExpansionListeners.add(listener)
  return () => allExpansionListeners.delete(listener)
}

/** A stable snapshot for consumers watching all agent disclosures. */
export function readWorktreeAgentExpansionRevision(): number {
  return expansionRevision
}

/** Bulk expansion must not scroll every newly opened compact list into view. */
export function isBulkAgentExpansion(
  worktreeId: string,
  executionHostId?: ExecutionHostId
): boolean {
  return bulkRevealedKeys.has(expansionKey(worktreeId, executionHostId))
}

/** Read the same disclosure snapshot mounted agent cards consume. */
export function readWorktreeAgentExpansionState(
  worktreeId: string,
  executionHostId: ExecutionHostId | undefined
): WorktreeAgentExpansionState {
  return readExpansionState(expansionKey(worktreeId, executionHostId))
}

/** Open requested disclosures without closing any existing ones. */
export function expandWorktreeAgentLists(
  expansions: ReadonlyMap<HostScopedWorktreeKey, WorktreeAgentExpansionState>
): void {
  bulkRevealedKeys = new Set(expansions.keys())
  for (const [key, requested] of expansions) {
    const previous = readExpansionState(key)
    persistExpansionState(key, {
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
    })
    notifyExpansion(key)
  }
}

/** Release disclosures only after the workspace catalog has settled. */
export function pruneWorktreeAgentExpansions(worktreeIds: ReadonlySet<string>): void {
  for (const key of expansionByKey.keys()) {
    if (!worktreeIds.has(getWorktreeIdFromHostIdentity(key))) {
      expansionByKey.delete(key)
      notifyExpansion(key)
    }
  }
  bulkRevealedKeys = new Set(
    [...bulkRevealedKeys].filter((key) => worktreeIds.has(getWorktreeIdFromHostIdentity(key)))
  )
}

function readExpansionState(key: HostScopedWorktreeKey): WorktreeAgentExpansionState {
  return expansionByKey.get(key) ?? DEFAULT_EXPANSION_STATE
}

function persistExpansionState(
  key: HostScopedWorktreeKey,
  state: WorktreeAgentExpansionState
): void {
  // Refresh LRU order and retain only non-default disclosures.
  expansionByKey.delete(key)
  if (
    state.compactRootListExpanded ||
    state.expandedLineageParents.size > 0 ||
    state.expandedIdleChildGroups.size > 0
  ) {
    expansionByKey.set(key, state)
    trimPersistedExpansions()
  }
}

const expansionListeners = new Map<HostScopedWorktreeKey, Set<() => void>>()

/** Unfold a card's agent list from outside the card, e.g. when a rolled-up slot opens one of its agents. */
export function expandWorktreeAgentList(
  worktreeId: string,
  executionHostId: ExecutionHostId | undefined
): void {
  const key = expansionKey(worktreeId, executionHostId)
  const base = readExpansionState(key)
  if (base.compactRootListExpanded) {
    return
  }
  persistExpansionState(key, { ...base, compactRootListExpanded: true })
  notifyExpansion(key)
}

function notifyExpansion(key: HostScopedWorktreeKey): void {
  expansionRevision += 1
  for (const listener of expansionListeners.get(key) ?? []) {
    listener()
  }
  for (const listener of allExpansionListeners) {
    listener()
  }
}

function subscribeExpansion(key: HostScopedWorktreeKey, listener: () => void): () => void {
  let listeners = expansionListeners.get(key)
  if (!listeners) {
    listeners = new Set()
    expansionListeners.set(key, listeners)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      expansionListeners.delete(key)
    }
  }
}

function toggleKey(keys: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(keys)
  if (!next.delete(key)) {
    next.add(key)
  }
  return next
}

export type WorktreeAgentExpansionControls = {
  expandedLineageParents: ReadonlySet<string>
  expandedIdleChildGroups: ReadonlySet<string>
  compactRootListExpanded: boolean
  toggleLineageParent: (paneKey: string) => void
  toggleIdleChildGroup: (parentPaneKey: string) => void
  toggleCompactRootList: () => void
}

const noopUnsubscribe = (): void => {}
const subscribeToNothing = (): (() => void) => noopUnsubscribe
const getDefaultExpansionState = (): WorktreeAgentExpansionState => DEFAULT_EXPANSION_STATE

/** Restore each worktree’s disclosures across virtualizer and sibling-lineage remounts. */
export function useWorktreeAgentExpansionState(
  worktreeId: string,
  executionHostId: ExecutionHostId | undefined,
  enabled = true
): WorktreeAgentExpansionControls {
  const key = expansionKey(worktreeId, executionHostId)
  const subscribe = useCallback((listener: () => void) => subscribeExpansion(key, listener), [key])
  const getSnapshot = useCallback(() => readExpansionState(key), [key])
  const current = useSyncExternalStore(
    enabled ? subscribe : subscribeToNothing,
    enabled ? getSnapshot : getDefaultExpansionState,
    enabled ? getSnapshot : getDefaultExpansionState
  )

  const commit = useCallback(
    (next: WorktreeAgentExpansionState) => {
      bulkRevealedKeys.delete(key)
      persistExpansionState(key, next)
      notifyExpansion(key)
    },
    [key]
  )

  const toggleLineageParent = useCallback(
    (paneKey: string) => {
      const base = readExpansionState(key)
      commit({ ...base, expandedLineageParents: toggleKey(base.expandedLineageParents, paneKey) })
    },
    [commit, key]
  )

  const toggleIdleChildGroup = useCallback(
    (parentPaneKey: string) => {
      const base = readExpansionState(key)
      commit({
        ...base,
        expandedIdleChildGroups: toggleKey(base.expandedIdleChildGroups, parentPaneKey)
      })
    },
    [commit, key]
  )

  const toggleCompactRootList = useCallback(() => {
    const base = readExpansionState(key)
    commit({ ...base, compactRootListExpanded: !base.compactRootListExpanded })
  }, [commit, key])

  return {
    expandedLineageParents: current.expandedLineageParents,
    expandedIdleChildGroups: current.expandedIdleChildGroups,
    compactRootListExpanded: current.compactRootListExpanded,
    toggleLineageParent,
    toggleIdleChildGroup,
    toggleCompactRootList
  }
}

export function clearWorktreeAgentExpansionStateForTests(): void {
  expansionByKey.clear()
  bulkRevealedKeys = new Set()
}

export function seedWorktreeAgentExpansionStateForTests(
  worktreeId: string,
  state: WorktreeAgentExpansionState,
  executionHostId?: ExecutionHostId
): void {
  persistExpansionState(expansionKey(worktreeId, executionHostId), state)
}
