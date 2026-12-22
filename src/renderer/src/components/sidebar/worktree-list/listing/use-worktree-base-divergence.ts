import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { projectWorktreeParentsFromState } from '../../project-worktree-parents-from-state'
import { getWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'
import { useAppStore } from '@/store'
import { getConnectionId } from '@/lib/workspace/ownership/connection-context'
import { resolveOwner } from '@/lib/workspace/ownership/resolve-owner'
import { getRuntimeRepoBaseRefDefault } from '@/runtime/source-control/references/runtime-repo-client'
import { installWindowVisibilityTimeoutPoller } from '@/lib/window-activity/window-visibility-timeout-poller'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import type { GitBaseDivergence } from '../../../../../../shared/git/diff/git-diff-compare-types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { WORKTREE_REINTEGRATED_EVENT } from '../../use-worktree-reintegration'
import {
  mobileParentDivergence,
  probeFirstResolvingBase,
  selectBaseDivergenceTargets
} from './worktree-base-divergence-targets'

export type WorktreeBaseDivergence = GitBaseDivergence & { baseRef: string }

const EMPTY_DIVERGENCE_MAP: ReadonlyMap<string, WorktreeBaseDivergence> = new Map()

export const WORKTREE_BASE_DIVERGENCE_SWEEP_INTERVAL_MS = 60_000

/** Commits each non-primary local worktree is ahead of and behind its base ref, for the
 *  sidebar cards. Modelled on the dirty sweep (`useProjectUncommittedChanges`). */
export function useWorktreeBaseDivergence(args: {
  worktrees: readonly Worktree[]
  repoMap: ReadonlyMap<string, Repo>
}) {
  const { worktrees, repoMap } = args
  const [divergenceByWorktreeId, setDivergenceByWorktreeId] =
    useState<ReadonlyMap<string, WorktreeBaseDivergence>>(EMPTY_DIVERGENCE_MAP)

  const [mobileBases, setMobileBases] = useState(EMPTY_DIVERGENCE_MAP)

  // Why refs: the sweep must read the latest rows without reinstalling the poller.
  const inputsRef = useRef({ worktrees, repoMap })
  inputsRef.current = { worktrees, repoMap }
  const divergenceRef = useRef(divergenceByWorktreeId)
  divergenceRef.current = divergenceByWorktreeId

  const membershipKey = useMemo(
    () =>
      worktrees
        .map((worktree) => {
          const repo = repoMap.get(worktree.repoId)
          return [
            worktree.id,
            worktree.path,
            worktree.repoId,
            worktree.branch,
            worktree.instanceId ?? '',
            worktree.baseRef ?? '',
            repo?.kind ?? '',
            repo?.connectionId ?? '',
            repo?.worktreeBaseRef ?? ''
          ].join('\0')
        })
        .sort()
        .join('\n'),
    [worktrees, repoMap]
  )

  const sweep = useCallback(async (signal: AbortSignal): Promise<void> => {
    const state = useAppStore.getState()
    const parents = projectWorktreeParentsFromState(state)
    const parentById = new Map<string, Worktree>()
    for (const row of inputsRef.current.worktrees) {
      const parent = parents?.get(getWorktreeHostIdentity(row))
      if (parent && (!row.hostId || row.hostId === LOCAL_EXECUTION_HOST_ID)) {
        parentById.set(row.id, parent)
      }
    }
    const mobile = new Map<string, WorktreeBaseDivergence>()
    const targets = selectBaseDivergenceTargets({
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
    const defaultBaseRefByRepoId = new Map<string, Promise<string | null>>()
    const resolveDefaultBaseRef = (repoId: string): Promise<string | null> => {
      let pending = defaultBaseRefByRepoId.get(repoId)
      if (!pending) {
        // Why no catch: a failed lookup must keep the previous counts, not read as "no default".
        pending = getRuntimeRepoBaseRefDefault(LOCAL_EXECUTION_HOST_ID, repoId).then(
          (result) => result.defaultBaseRef
        )
        defaultBaseRefByRepoId.set(repoId, pending)
      }
      return pending
    }
    const probed = new Map<string, WorktreeBaseDivergence>()
    await Promise.all(
      targets.map(async (target) => {
        // Why keep the previous value on failure: an unanswered probe is not "level with base".
        const keepPrevious = (): void => {
          const previous = divergenceRef.current.get(target.worktreeId)
          if (previous) {
            probed.set(target.worktreeId, previous)
          }
        }
        const probe = async (baseRef: string) => {
          signal.throwIfAborted()
          return window.api.git.baseDivergence({
            worktreePath: target.worktreePath,
            baseRef,
            connectionId: getConnectionId(target.worktreeId) ?? undefined
          })
        }
        try {
          const divergence = await probeFirstResolvingBase({
            pinnedBaseRefs: target.pinnedBaseRefs,
            resolveDefaultBaseRef: () => resolveDefaultBaseRef(target.repoId),
            probe
          })
          if (divergence) {
            probed.set(target.worktreeId, divergence)
          }
        } catch {
          keepPrevious()
        }
        try {
          const comparison = await mobileParentDivergence(
            parentById.get(target.worktreeId),
            target.repoId,
            probed.get(target.worktreeId) ?? null,
            probe
          )
          if (comparison) {
            mobile.set(target.worktreeId, comparison)
          }
        } catch {
          // A failed parent lookup must not relabel the desktop base counts.
        }
      })
    )
    if (signal.aborted) {
      return
    }
    setDivergenceByWorktreeId(probed)
    setMobileBases(mobile)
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

  return { baseDivergenceByWorktreeId: divergenceByWorktreeId, mobileBases }
}
