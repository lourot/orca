import {
  folderWorkspaceKey,
  type WorkspaceKey,
  worktreeWorkspaceKey
} from '../../../shared/workspace/identity/workspace-scope'
import type { PersistedState } from '../../../shared/orca-profiles/persisted-state-types'
import type { ExecutionHostId } from '../../../shared/execution-host/execution-host'
import { withCrossStoreChildKey } from '../../../shared/worktree/lineage/cross-store-lineage-records'
import {
  workspaceSessionPartitionHostId,
  workspaceSessionPartitionIdsForHost
} from '../../../shared/workspace-session/workspace-session-partition-owner'
import { migrateWorkspaceSessionWorktreeIdentity } from './worktree-identity-session-migration'
import { foldWorktreeSessionDestination } from './worktree-identity-session-merge'
import { replaceWorkspaceSessionPartitions } from '../restoring-sessions/workspace-session-partition-replacement'
import type { WorkspaceSessionState } from '../../../shared/workspace-session/workspace-session-state-types'

/** True when migrateWorktreeIdentity(state, oldWorktreeId, newWorktreeId) would overwrite state keyed by newWorktreeId (metadata aside). */
export function hasWorktreeIdentityMigrationCollision(
  state: PersistedState,
  oldWorktreeId: string,
  newWorktreeId: string
): boolean {
  const newWorkspaceKey = worktreeWorkspaceKey(newWorktreeId)
  // The reverse move edits a session only when the session already references the destination.
  const sessionCollides = (session: WorkspaceSessionState | undefined): boolean =>
    !!session &&
    migrateWorkspaceSessionWorktreeIdentity(session, newWorktreeId, oldWorktreeId) !== null
  // Children keep the parent's instance id, which the move would replace with the old id's.
  return (
    newWorktreeId in state.worktreeLineageById ||
    newWorkspaceKey in state.workspaceLineageByChildKey ||
    newWorkspaceKey in (state.crossStoreLineageByChildKey ?? {}) ||
    Object.values(state.worktreeLineageById).some(
      (lineage) => lineage.parentWorktreeId === newWorktreeId
    ) ||
    Object.values(state.workspaceLineageByChildKey).some(
      (lineage) => lineage.parentWorkspaceKey === newWorkspaceKey
    ) ||
    sessionCollides(state.workspaceSession) ||
    Object.values(state.workspaceSessionsByHostId ?? {}).some(sessionCollides) ||
    worktreeKeyedRecords(state).some((record) => newWorktreeId in record)
  )
}

/** True when migrateWorktreeIdentity(state, oldWorktreeId, newWorktreeId) would rewrite a session
 *  partition `hostId` does not own; canonical locator aliases stay host-scoped, so such a rewrite
 *  would strand the other host's saved session under an id its alias no longer names. */
export function worktreeIdentityMigrationTouchesOtherHostSessions(
  state: PersistedState,
  oldWorktreeId: string,
  newWorktreeId: string,
  hostId: ExecutionHostId,
  /** Two spellings of one checkout: another host's "last active workspace" pointer may follow. */
  allowActivePointers = false
): boolean {
  const owned = new Set<ExecutionHostId>(workspaceSessionPartitionIdsForHost(hostId))
  return Object.entries(state.workspaceSessionsByHostId ?? {}).some(
    ([partition, session]) =>
      !owned.has(workspaceSessionPartitionHostId(partition)) &&
      !!session &&
      migrateWorkspaceSessionWorktreeIdentity(
        allowActivePointers ? withoutActivePointers(session) : session,
        oldWorktreeId,
        newWorktreeId
      ) !== null
  )
}

/** The fields that only name which workspace was focused; they carry no saved rows. */
function withoutActivePointers(session: WorkspaceSessionState): WorkspaceSessionState {
  const {
    activeWorktreeId: _worktree,
    activeWorkspaceKey: _workspace,
    activeWorktreeIdsOnShutdown: _shutdown,
    lastVisitedAtByWorktreeId: _visited,
    ...rest
  } = session
  return { ...rest, activeWorktreeId: null }
}

export type WorktreeIdentityMigrationState = Pick<PersistedState, 'worktreeMeta'> &
  Partial<
    Pick<
      PersistedState,
      | 'worktreeMetaByIdentity'
      | 'worktreeLineageById'
      | 'workspaceLineageByChildKey'
      | 'crossStoreLineageByChildKey'
      | 'workspaceSession'
      | 'workspaceSessionsByHostId'
      | 'mobileClientTabSelectionsByDeviceId'
    >
  > & {
    ui?: Partial<PersistedState['ui']>
  }

/** Plain records keyed by worktree id; the migration moves and the collision check probes the same list. */
function worktreeKeyedRecords(state: WorktreeIdentityMigrationState): Record<string, unknown>[] {
  const ui = state.ui
  const records: (Record<string, unknown> | undefined)[] = [
    ...Object.values(state.mobileClientTabSelectionsByDeviceId ?? {}),
    ui?.explorerDisplayRootByWorktree,
    ui?.gitGraphFiltersByWorktree,
    ui?.showDotfilesByWorktree,
    ui?.notificationsMutedByWorktree
  ]
  return records.filter((record) => record !== undefined)
}

/** Mutate worktree references in place (sessions are replaced); return whether anything changed so callers can gate persistence. */
export function migrateWorktreeIdentity(
  state: WorktreeIdentityMigrationState,
  oldWorktreeId: string,
  newWorktreeId: string,
  /** Two spellings of one checkout: fold the destination's session rows in rather than overwrite. */
  mergeDestination = false
): boolean {
  if (oldWorktreeId === newWorktreeId) {
    return false
  }
  const oldWorkspaceKey: WorkspaceKey = oldWorktreeId.startsWith('folder:')
    ? folderWorkspaceKey(oldWorktreeId.slice('folder:'.length))
    : worktreeWorkspaceKey(oldWorktreeId)
  const newWorkspaceKey = worktreeWorkspaceKey(newWorktreeId)
  const moveKey = <T>(
    record: Record<string, T>,
    mapValue: (value: T) => T = (value) => value
  ): boolean => {
    if (!(oldWorktreeId in record)) {
      return false
    }
    record[newWorktreeId] = mapValue(record[oldWorktreeId])
    delete record[oldWorktreeId]
    return true
  }
  const withNewWorktreeId = <T extends { worktreeId: string }>(value: T): T =>
    value.worktreeId === oldWorktreeId ? { ...value, worktreeId: newWorktreeId } : value
  const oldWorktreePath = splitWorktreeIdForFilesystem(oldWorktreeId)?.worktreePath
  const newWorktreePath = splitWorktreeIdForFilesystem(newWorktreeId)?.worktreePath
  const withNewBrowserWorktreeId = <T extends BrowserPage | BrowserWorkspace>(value: T): T => {
    const renamedValue = withNewWorktreeId(value)
    return value.docLocation?.worktreeId === oldWorktreeId
      ? {
          ...renamedValue,
          docLocation: remapBrowserPageDocLocation(
            value.docLocation,
            oldWorktreeId,
            newWorktreeId,
            oldWorktreePath,
            newWorktreePath
          )
        }
      : renamedValue
  }
  const migrateSession = (session: WorkspaceSessionState | undefined): boolean => {
    if (!session) {
      return false
    }
    let sessionChanged = false
    /** Known collision: source overwrites existing target on partial/repeated moves; no revision proves which is newer. */
    const moveSessionKey = <T>(
      record: Record<string, T> | undefined,
      mapValue: (value: T) => T = (value) => value
    ): boolean => {
      if (!record) {
        return false
      }
      let moved = false
      const pairs: [string, string][] = [
        [oldWorktreeId, newWorktreeId],
        [oldWorkspaceKey, newWorkspaceKey]
      ]
      for (const [oldKey, newKey] of pairs) {
        if (!(oldKey in record)) {
          continue
        }
        record[newKey] = mapValue(record[oldKey])
        delete record[oldKey]
        moved = true
      }
      return moved
    }

    sessionChanged =
      moveSessionKey(session.tabsByWorktree, (tabs) => tabs.map(withNewWorktreeId)) ||
      sessionChanged
    sessionChanged =
      moveSessionKey(session.openFilesByWorktree, (files) => files.map(withNewWorktreeId)) ||
      sessionChanged
    sessionChanged = moveSessionKey(session.activeFileIdByWorktree) || sessionChanged
    sessionChanged =
      moveSessionKey(session.browserTabsByWorktree, (workspaces) =>
        workspaces.map(withNewBrowserWorktreeId)
      ) || sessionChanged
    if (session.browserPagesByWorkspace) {
      let pagesChanged = false
      const nextPagesByWorkspace = { ...session.browserPagesByWorkspace }
      for (const [workspaceId, pages] of Object.entries(nextPagesByWorkspace)) {
        if (
          !pages.some(
            (page) =>
              page.worktreeId === oldWorktreeId || page.docLocation?.worktreeId === oldWorktreeId
          )
        ) {
          continue
        }
        nextPagesByWorkspace[workspaceId] = pages.map(withNewBrowserWorktreeId)
        pagesChanged = true
      }
      if (pagesChanged) {
        session.browserPagesByWorkspace = nextPagesByWorkspace
        sessionChanged = true
      }
    }
    // Rehydration requires workspaceId to match its map key; rekeying alone would strand pages.
    sessionChanged =
      moveSessionKey(session.clientHostedBrowserPagesByWorktree, (rows) =>
        rows.map((row) =>
          row.workspaceId === oldWorktreeId ? { ...row, workspaceId: newWorktreeId } : row
        )
      ) || sessionChanged
    sessionChanged = moveSessionKey(session.activeBrowserTabIdByWorktree) || sessionChanged
    sessionChanged =
      moveSessionKey(session.detachedBrowserAnnotationsByWorktree, (groups) =>
        groups.map((group) =>
          group.origin.docLocation?.worktreeId === oldWorktreeId
            ? {
                ...group,
                origin: {
                  ...group.origin,
                  docLocation: remapBrowserPageDocLocation(
                    group.origin.docLocation,
                    oldWorktreeId,
                    newWorktreeId,
                    oldWorktreePath,
                    newWorktreePath
                  )
                }
              }
            : group
        )
      ) || sessionChanged
    sessionChanged = moveSessionKey(session.activeTabTypeByWorktree) || sessionChanged
    sessionChanged = moveSessionKey(session.activeTabIdByWorktree) || sessionChanged
    sessionChanged =
      moveSessionKey(session.unifiedTabs, (tabs) => tabs.map(withNewWorktreeId)) || sessionChanged
    sessionChanged =
      moveSessionKey(session.tabGroups, (groups) => groups.map(withNewWorktreeId)) || sessionChanged
    sessionChanged = moveSessionKey(session.tabGroupLayouts) || sessionChanged
    sessionChanged = moveSessionKey(session.activeGroupIdByWorktree) || sessionChanged
    if (session.lastVisitedAtByWorktreeId) {
      const nextRecency = { ...session.lastVisitedAtByWorktreeId }
      let recencyChanged = false
      for (const [key, value] of Object.entries(session.lastVisitedAtByWorktreeId)) {
        const rawId = isWorktreeHostIdentity(key) ? getWorktreeIdFromHostIdentity(key) : key
        if (rawId !== oldWorktreeId) {
          continue
        }
        const nextKey = isWorktreeHostIdentity(key)
          ? `${key.slice(0, key.length - rawId.length)}${newWorktreeId}`
          : newWorktreeId
        // Partial migrations can retain both IDs; max prevents recency regression.
        const existing = nextRecency[nextKey]
        nextRecency[nextKey] = existing === undefined ? value : Math.max(existing, value)
        delete nextRecency[key]
        recencyChanged = true
      }
      if (recencyChanged) {
        session.lastVisitedAtByWorktreeId = nextRecency
        sessionChanged = true
      }
    }
    sessionChanged =
      moveSessionKey(session.defaultTerminalTabsAppliedByWorktreeId) || sessionChanged
    if (session.activeWorktreeIdsOnShutdown?.includes(oldWorktreeId)) {
      session.activeWorktreeIdsOnShutdown = session.activeWorktreeIdsOnShutdown.map((id) =>
        id === oldWorktreeId ? newWorktreeId : id
      )
      sessionChanged = true
    }
    if (session.activeWorktreeId === oldWorktreeId) {
      session.activeWorktreeId = newWorktreeId
      sessionChanged = true
    }
    if (session.activeWorkspaceKey === oldWorkspaceKey) {
      session.activeWorkspaceKey = newWorkspaceKey
      sessionChanged = true
    }
    // Pane/tab/environment-keyed rows still carry worktree IDs in values; explicit typed fields retain census coverage.
    const nextSleeping = repointRowRecord(
      session.sleepingAgentSessionsByPaneKey,
      oldWorktreeId,
      newWorktreeId
    )
    if (nextSleeping) {
      session.sleepingAgentSessionsByPaneKey = nextSleeping
      sessionChanged = true
    }
    const nextSurfaceTombstones = repointRowRecord(
      session.terminalSurfaceTombstonesByPaneKey,
      oldWorktreeId,
      newWorktreeId
    )
    if (nextSurfaceTombstones) {
      session.terminalSurfaceTombstonesByPaneKey = nextSurfaceTombstones
      sessionChanged = true
    }
    const nextClosedTombstones = repointRowRecord(
      session.closedTerminalTabTombstonesByTabId,
      oldWorktreeId,
      newWorktreeId
    )
    if (nextClosedTombstones) {
      session.closedTerminalTabTombstonesByTabId = nextClosedTombstones
      sessionChanged = true
    }
    const nextClosedPanes = repointRowRecord(
      session.closedTerminalPanesByPaneKey,
      oldWorktreeId,
      newWorktreeId
    )
    if (nextClosedPanes) {
      session.closedTerminalPanesByPaneKey = nextClosedPanes
      sessionChanged = true
    }
    const nextCloseIntents = repointRowArrays(
      session.clientHostedBrowserCloseIntentsByEnvironment,
      oldWorktreeId,
      newWorktreeId
    )
    if (nextCloseIntents) {
      session.clientHostedBrowserCloseIntentsByEnvironment = nextCloseIntents
      sessionChanged = true
    }
    const nextPairedTabCloseIntents = repointRowArrays(
      session.pairedTerminalTabCloseIntentsByEnvironment,
      oldWorktreeId,
      newWorktreeId
    )
    if (nextPairedTabCloseIntents) {
      session.pairedTerminalTabCloseIntentsByEnvironment = nextPairedTabCloseIntents
      sessionChanged = true
    }
    return sessionChanged
  }

  let changed = moveKey(state.worktreeMeta)
  // Retain the prior ID so existing terminal sessions do not become orphans.
  const newMeta = state.worktreeMeta[newWorktreeId]
  if (newMeta) {
    const prior = newMeta.priorWorktreeIds ?? []
    if (!prior.includes(oldWorktreeId)) {
      // Replace the row: saves memoize each row's JSON by reference, so an in-place edit is never written.
      const withPrior = { ...newMeta, priorWorktreeIds: [...prior, oldWorktreeId] }
      state.worktreeMeta[newWorktreeId] = withPrior
      const byIdentity = state.worktreeMetaByIdentity ?? {}
      for (const identityKey of Object.keys(byIdentity)) {
        if (byIdentity[identityKey] === newMeta) {
          byIdentity[identityKey] = withPrior
        }
      }
      changed = true
    }
  }

  const worktreeLineageById = state.worktreeLineageById
  if (worktreeLineageById) {
    changed = moveKey(worktreeLineageById) || changed
    const movedLineage = worktreeLineageById[newWorktreeId]
    if (movedLineage && movedLineage.worktreeId === oldWorktreeId) {
      movedLineage.worktreeId = newWorktreeId
      // Repairing an already-rekeyed row still needs a save.
      changed = true
    }
    // Keep children's path-derived parent IDs consistent; parent instance identity stays stable.
    for (const lineage of Object.values(worktreeLineageById)) {
      if (lineage.parentWorktreeId === oldWorktreeId) {
        lineage.parentWorktreeId = newWorktreeId
        changed = true
      }
    }
  }

  const workspaceLineageByChildKey = state.workspaceLineageByChildKey
  if (workspaceLineageByChildKey && oldWorkspaceKey in workspaceLineageByChildKey) {
    const lineage = workspaceLineageByChildKey[oldWorkspaceKey]
    workspaceLineageByChildKey[newWorkspaceKey] = {
      ...lineage,
      childWorkspaceKey: newWorkspaceKey
    }
    delete workspaceLineageByChildKey[oldWorkspaceKey]
    changed = true
  }
  // Only the child moves; a cross-store parent names another store's workspace, never this one.
  if (state.crossStoreLineageByChildKey && oldWorkspaceKey in state.crossStoreLineageByChildKey) {
    state.crossStoreLineageByChildKey[newWorkspaceKey] = withCrossStoreChildKey(
      state.crossStoreLineageByChildKey[oldWorkspaceKey],
      newWorkspaceKey
    )
    delete state.crossStoreLineageByChildKey[oldWorkspaceKey]
    changed = true
  }
  if (workspaceLineageByChildKey) {
    for (const [childKey, lineage] of Object.entries(workspaceLineageByChildKey)) {
      if (lineage.parentWorkspaceKey === oldWorkspaceKey) {
        workspaceLineageByChildKey[childKey as WorkspaceKey] = {
          ...lineage,
          parentWorkspaceKey: newWorkspaceKey
        }
        changed = true
      }
    }
  }

  // Publish replacements: rollback of an in-flight session write keeps the previous objects.
  const migrateSession = (session: WorkspaceSessionState): WorkspaceSessionState | null => {
    const folded = mergeDestination
      ? foldWorktreeSessionDestination(session, oldWorktreeId, newWorktreeId)
      : null
    return (
      migrateWorkspaceSessionWorktreeIdentity(folded ?? session, oldWorktreeId, newWorktreeId) ??
      folded
    )
  }
  const localSession = state.workspaceSession && migrateSession(state.workspaceSession)
  if (localSession) {
    state.workspaceSession = localSession
    changed = true
  }
  const partitions = replaceWorkspaceSessionPartitions(
    state.workspaceSessionsByHostId,
    migrateSession
  )
  if (partitions !== state.workspaceSessionsByHostId) {
    state.workspaceSessionsByHostId = partitions
    changed = true
  }
  for (const record of worktreeKeyedRecords(state)) {
    changed = moveKey(record) || changed
  }

  return changed
}
