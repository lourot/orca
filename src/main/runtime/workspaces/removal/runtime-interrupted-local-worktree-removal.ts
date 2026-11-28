import {
  throwIfSignalAborted,
  waitForPromiseWithSignal
} from '../../../../shared/concurrency/abort-signal-reason'
import type { RemoveWorktreeResult } from '../../../../shared/worktree/create-types'
import { getRepoExecutionHostId, LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import type { RuntimeStore } from '../../construction/runtime-store-contract'
import {
  releaseStartupRemovalFence,
  type BackgroundWorktreeRemovalJob
} from '../../../workspaces/removal/worktree-background-removal'
import {
  resolveWorktreeRemovalMetadata,
  resolveWorktreeRemovalRepoOwner
} from '../../../workspaces/removal/worktree-removal-repo-owner'
import type { RuntimePreservedBranchCleanup } from '../../repositories/runtime-preserved-branch-cleanup'
import { listVisibleWorktreeGraphSharedStrict } from '../../../git/worktrees/catalog/worktree-scan-cache'
import { usesNativeWindowsRemoval } from '../../../git/worktrees/removal/windows-worktree-removal'
import {
  deleteBranchOfUnregisteredWorktree,
  finishUnregisteredWorktreeRemoval
} from '../../../git/worktrees/removal/worktree-removal'
import { areWorktreePathsEqual } from '../../../git/worktrees/catalog/worktree-path-comparison'
import { getLocalProjectWorktreeGitOptions } from '../../../workspaces/execution-host/project-runtime-git-options'
import {
  findRegisteredDeletableWorktree,
  ORPHANED_WORKTREE_DIRECTORY_MESSAGE
} from '../../../workspaces/removal/worktree-removal-safety'
import {
  assertUnregisteredCheckoutMarkerAbsent,
  assertCheckoutNotReplaced,
  assertLeftoverIsRecordedCheckout,
  assertUnregisteredLeftoverRemovable,
  isLeftoverStillRemovable,
  isRecordedCheckout,
  differentCheckoutAtPathError,
  worktreeRemovalOutcome
} from '../../../workspaces/removal/worktree-removal-leftover'
import { checkoutRegistrationAfterTrash } from '../../../workspaces/removal/worktree-registration-after-trash'
import { CLIENT_REMOVAL_HOME } from '../../../workspaces/removal/worktree-removal-home-guard'
import { readCheckoutRootState } from '../../../workspaces/removal/worktree-removal-gitdir-identity'
import { isPrunableGitFileWorktree } from '../../../workspaces/removal/worktree-prunable-git-file'
import { removeStaleLocalWorktreeRegistration } from '../../../workspaces/removal/local-worktree-removal-recovery'
import type { WorktreeRemovalRecord } from '../../../workspaces/removal/worktree-removal-records'
import { recordWorktreeTrashPath } from '../../../workspaces/removal/worktree-removal-table'
import {
  removeWorktreeTrashPath,
  renameDirectoryToWorktreeTrash
} from '../../../workspaces/removal/worktree-trash'
import {
  cleanupRemovedWorktreePushTarget,
  type RuntimeLocalWorktreeRemovalFinishArgs
} from './runtime-registered-local-worktree-removal'
import { finishRuntimeLocalWorktreeRemoval } from './runtime-local-worktree-removal-finish'

type InterruptedWorktreeRemovalHost = {
  store: RuntimeStore
  acquireWatcherRemoval: (path: string) => Promise<{ finish: (removed: boolean) => Promise<void> }>
  closeWatchers: (path: string) => Promise<void>
  preservedBranchCleanup: Pick<RuntimePreservedBranchCleanup, 'preserveHead' | 'remember'>
  /** A retry's teardown: terminals opened in the folder before the user removed it. */
  stopPtys?: () => Promise<void>
  /** Drops the worktree's host state (metadata, history, caches), as every removal path does. */
  purge: (record: WorktreeRemovalRecord) => void | Promise<void>
  onRemoved: (record: WorktreeRemovalRecord) => void
  publish: (repoId: string) => void
}

/** The background job that finishes one interrupted removal on this host. */
export function interruptedLocalWorktreeRemovalJob(
  record: WorktreeRemovalRecord,
  host: InterruptedWorktreeRemovalHost
): BackgroundWorktreeRemovalJob {
  const resolveRemovedPushTarget = () =>
    resolveWorktreeRemovalMetadata(
      host.store,
      record.repoId,
      record.worktreeId,
      LOCAL_EXECUTION_HOST_ID
    )?.pushTarget
  return {
    run: async (stopSignal) => {
      const removedPushTarget = resolveRemovedPushTarget()
      const { result, notifyRemoved } = await finishInterruptedLocalWorktreeRemoval({
        record,
        store: host.store,
        stopSignal,
        removedPushTarget,
        acquireWatcherRemoval: (path) => {
          // Take the gate in the same tick as the loading fence so no spawn can enter between them.
          releaseStartupRemovalFence(record.worktreeId)
          return host.acquireWatcherRemoval(path)
        },
        closeWatchers: host.closeWatchers,
        stopPtys: host.stopPtys,
        preserveBranchHead: (result, fallbackHead) =>
          host.preservedBranchCleanup.preserveHead(result, fallbackHead),
        // remember() clears the cleanup target when no branch was preserved.
        finishRemoval: async (result, _rememberBranch, fallbackHead) => {
          host.preservedBranchCleanup.remember(
            record.worktreeId,
            undefined,
            result,
            fallbackHead,
            removedPushTarget
          )
          await host.purge(record)
        }
      })
      if (notifyRemoved) {
        host.onRemoved(record)
      }
      return result
    },
    publish: () => host.publish(record.repoId)
  }
}

type InterruptedLocalWorktreeRemovalArgs = Pick<
  RuntimeLocalWorktreeRemovalFinishArgs,
  'removedPushTarget' | 'closeWatchers' | 'preserveBranchHead' | 'finishRemoval'
> & {
  store: RuntimeStore
  record: WorktreeRemovalRecord
  acquireWatcherRemoval: (path: string) => Promise<{ finish: (removed: boolean) => Promise<void> }>
  stopPtys?: () => Promise<void>
  stopSignal: AbortSignal
}

/** Finish from current Git/disk evidence; delete only moved-aside trash for unregistered folders. */
async function finishInterruptedLocalWorktreeRemoval(
  args: InterruptedLocalWorktreeRemovalArgs
): Promise<{ result: RemoveWorktreeResult; notifyRemoved: boolean }> {
  const { record, store } = args
  const finalizeOnly = record.failure?.needsFinalization === true
  const repo = store.getRepo(record.repoId)
  if (!repo) {
    console.warn(`[worktrees] dropping removal of ${record.worktreePath}: its repo is gone`)
    return { result: {}, notifyRemoved: true }
  }
  if (
    finalizeOnly &&
    (getRepoExecutionHostId(repo) !== LOCAL_EXECUTION_HOST_ID ||
      !areWorktreePathsEqual(repo.path, record.repoPath))
  ) {
    throw differentCheckoutAtPathError(record.worktreePath)
  }
  const localOptions = getLocalProjectWorktreeGitOptions(store, repo)
  const finishArgs: RuntimeLocalWorktreeRemovalFinishArgs = {
    store,
    removedPushTarget: args.removedPushTarget,
    closeWatchers: args.closeWatchers,
    preserveBranchHead: args.preserveBranchHead,
    finishRemoval: args.finishRemoval,
    repo,
    localOptions,
    force: record.force,
    deleteBranch: record.deleteBranch,
    target: { id: record.worktreeId }
  }
  const worktrees = await listWorktreesStrict(repo.path, localOptions)
  const registered = worktrees.some((worktree) =>
    areWorktreePathsEqual(worktree.path, record.worktreePath)
  )
  if (finalizeOnly && registered) {
    throw differentCheckoutAtPathError(record.worktreePath)
  }
  let deletable = registered
    ? findRegisteredDeletableWorktree(
        repo.path,
        record.worktreePath,
        worktrees,
        CLIENT_REMOVAL_HOME
      )
    : undefined
  if (registered && !deletable) {
    throw new Error(
      `Worktree registration changed during deletion: ${record.worktreePath}. Retry deletion.`
    )
  }
  if (deletable && !isRecordedCheckout(deletable, record)) {
    throw differentCheckoutAtPathError(record.worktreePath)
  }
  const native = !finalizeOnly && usesNativeWindowsRemoval(record.worktreePath, localOptions)
  const removalOptions = {
    ...localOptions,
    deleteBranch: false,
    knownRemovedWorktree: {
      branch: record.branch ? `refs/heads/${record.branch}` : '',
      head: record.head
    },
    checkoutDeleteSignal: args.stopSignal
  }
  if (
    !native &&
    deletable &&
    (await waitForPromiseWithSignal(
      isPrunableGitFileWorktree(deletable, localOptions),
      args.stopSignal
    ))
  ) {
    throwIfSignalAborted(args.stopSignal)
    // Malformed `.git` registrations must keep their repair/prune refusal without touching files or admin records.
    await removeStaleLocalWorktreeRegistration({
      canonicalWorktreePath: deletable.path,
      repoPath: repo.path,
      localWorktreeGitOptions: localOptions,
      registeredWorktree: deletable,
      deleteBranch: false
    })
    deletable = undefined
  }
  // Check before teardown so refused folders retain terminals/watchers.
  const leftover =
    !deletable &&
    (await assertUnregisteredLeftoverRemovable(repo.path, record.worktreePath, worktrees))
  if (leftover && !record.force) {
    throw new Error(ORPHANED_WORKTREE_DIRECTORY_MESSAGE)
  }
  if (leftover) {
    await assertLeftoverIsRecordedCheckout(record, localOptions)
  }
  throwIfSignalAborted(args.stopSignal)
  const gate = await args.acquireWatcherRemoval(record.worktreePath)
  try {
    throwIfSignalAborted(args.stopSignal)
    await args.stopPtys?.()
    throwIfSignalAborted(args.stopSignal)
    // Teardown awaited: the folder may have been swapped for another checkout since the first check.
    if (deletable) {
      await checkNotReplaced()
    }
  } catch (error) {
    await gate.finish(false)
    throw error
  }
  if (deletable) {
    return finishRuntimeLocalWorktreeRemoval(
      finishArgs,
      deletable,
      gate,
      args.stopSignal,
      checkNotReplaced,
      markerOpts
    )
  }
  let result: RemoveWorktreeResult
  let removed = false
  try {
    if (native) {
      await removeWorktree(repo.path, record.worktreePath, record.force, removalOptions)
    }
    const branch =
      record.deleteBranch && record.branch ? { name: record.branch, head: record.head } : null
    if (finalizeOnly) {
      const current = await listWorktreesStrict(repo.path, localOptions)
      if (current.some((row) => areWorktreePathsEqual(row.path, record.worktreePath))) {
        throw differentCheckoutAtPathError(record.worktreePath)
      }
      await assertUnregisteredCheckoutGone(record.worktreePath, current)
      // A delayed retry cannot prove the recorded branch wasn't moved or recreated outside Orca.
      result = branch?.head
        ? { preservedBranch: { branchName: branch.name, head: branch.head } }
        : {}
      await cleanupRemovedWorktreePushTarget(finishArgs)
      args.finishRemoval(result, true, record.head)
      removed = true
      return result
    } else if (native) {
      await assertUnregisteredCheckoutGone(record.worktreePath)
      result = await deleteBranchOfUnregisteredWorktree(
        repo.path,
        record.worktreePath,
        branch,
        localOptions
      )
    } else {
      result = await finishUnregisteredWorktreeRemoval(
        repo.path,
        record.worktreePath,
        branch,
        // Recheck after teardown awaits in case a folder appeared meanwhile.
        () => assertUnregisteredCheckoutGone(record.worktreePath),
        localOptions
      )
    }
    result = record.trashPath
      ? await deleteBranchOfUnregisteredWorktree(
          repo.path,
          record.worktreePath,
          branch,
          localOptions
        )
      : await finishUnregisteredWorktreeRemoval(
          repo.path,
          record.worktreePath,
          branch,
          // Recheck after teardown awaits in case a checkout with `.git` appeared meanwhile.
          () => assertUnregisteredCheckoutMarkerAbsent(record.worktreePath, optionsWithSignal),
          localOptions
        )
    removed = true
  } finally {
    await gate.finish(removed)
  }
  return completeIfNotReplaced(result, true)
}

function localRemovalRepo(store: RuntimeStore, repoId: string) {
  const owner = resolveWorktreeRemovalRepoOwner(store, repoId, LOCAL_EXECUTION_HOST_ID)
  return owner.kind === 'resolved' ? owner.repo : undefined
}
