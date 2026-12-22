import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '@/store'
import { getConnectionId } from '@/lib/workspace/ownership/connection-context'
import { resolveOwner } from '@/lib/workspace/ownership/resolve-owner'
import { installWindowVisibilityTimeoutPoller } from '@/lib/window-activity/window-visibility-timeout-poller'
import { toRuntimeExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { GitUpstreamStatus } from '../../../../../../shared/git/status/git-status-types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { WORKTREE_REINTEGRATED_EVENT } from '../../use-worktree-reintegration'
import { WORKTREE_BASE_DIVERGENCE_SWEEP_INTERVAL_MS } from './use-worktree-base-divergence'
import {
  mergeUpstreamStatuses,
  selectUpstreamDivergenceTargets
} from './worktree-upstream-divergence-targets'

const EMPTY_STATUS_MAP: ReadonlyMap<string, GitUpstreamStatus> = new Map()
const EMPTY_STORE_SNAPSHOT: Readonly<Record<string, GitUpstreamStatus>> = {}

/** Commits each local worktree is ahead of and behind its remote-tracking branch, as of the
 *  last fetch (never fetches), for the sidebar cards. Modelled on `useWorktreeBaseDivergence`. */
export function useWorktreeUpstreamDivergence(args: {
  worktrees: readonly Worktree[]
  repoMap: ReadonlyMap<string, Repo>
}): ReadonlyMap<string, GitUpstreamStatus> {
  const { worktrees, repoMap } = args
  const [swept, setSwept] = useState<{
    statuses: ReadonlyMap<string, GitUpstreamStatus>
    storeAtSweepStart: Readonly<Record<string, GitUpstreamStatus>>
  }>({ statuses: EMPTY_STATUS_MAP, storeAtSweepStart: EMPTY_STORE_SNAPSHOT })
  const storeStatuses = useAppStore((state) => state.remoteStatusesByWorktree)

  // Why refs: the sweep must read the latest rows without reinstalling the poller.
  const inputsRef = useRef({ worktrees, repoMap })
  inputsRef.current = { worktrees, repoMap }
  const statusesRef = useRef(swept.statuses)
  statusesRef.current = swept.statuses

  const membershipKey = useMemo(
    () =>
      worktrees
        .map((worktree) => {
          const repo = repoMap.get(worktree.repoId)
          return [
            worktree.id,
            worktree.path,
            worktree.repoId,
            JSON.stringify(worktree.pushTarget ?? null),
            repo?.kind ?? '',
            repo?.connectionId ?? ''
          ].join('\0')
        })
        .sort()
        .join('\n'),
    [worktrees, repoMap]
  )

  const sweep = useCallback(async (signal: AbortSignal): Promise<void> => {
    const state = useAppStore.getState()
    const storeAtSweepStart = state.remoteStatusesByWorktree
    const targets = selectUpstreamDivergenceTargets({
      worktrees: inputsRef.current.worktrees,
      repoMap: inputsRef.current.repoMap,
      getExecutionHostId: (worktreeId) => {
        const owner = resolveOwner(state, { workspaceId: worktreeId })
        if (owner.kind !== 'resolved') {
          return null
        }
        const { endpoint, at } = owner.owner
        return endpoint.kind === 'self' ? at : toRuntimeExecutionHostId(endpoint.environmentId)
      }
    })
    const probed = new Map<string, GitUpstreamStatus>()
    await Promise.all(
      targets.map(async (target) => {
        try {
          signal.throwIfAborted()
          probed.set(
            target.worktreeId,
            await window.api.git.upstreamStatus({
              worktreePath: target.worktreePath,
              connectionId: getConnectionId(target.worktreeId) ?? undefined,
              ...(target.pushTarget ? { pushTarget: target.pushTarget } : {}),
              admissionTier: 'background'
            })
          )
        } catch {
          // Why keep the previous value: an unanswered probe is not "in sync with the remote".
          const previous = statusesRef.current.get(target.worktreeId)
          if (previous) {
            probed.set(target.worktreeId, previous)
          }
        }
      })
    )
    if (signal.aborted) {
      return
    }
    setSwept({ statuses: probed, storeAtSweepStart })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const dispose = installWindowVisibilityTimeoutPoller({
      run: () => sweep(controller.signal),
      getDelayMs: () => WORKTREE_BASE_DIVERGENCE_SWEEP_INTERVAL_MS
    })
    window.addEventListener(WORKTREE_REINTEGRATED_EVENT, dispose.refresh)
    return () => {
      window.removeEventListener(WORKTREE_REINTEGRATED_EVENT, dispose.refresh)
      controller.abort()
      dispose()
    }
  }, [membershipKey, sweep])

  return useMemo(
    () =>
      mergeUpstreamStatuses({
        swept: swept.statuses,
        store: storeStatuses,
        storeAtSweepStart: swept.storeAtSweepStart
      }),
    [swept, storeStatuses]
  )
}
