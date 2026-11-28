import { isRecordedCheckout, registeredRemovalCheckout } from './worktree-removal-leftover'
import type { WorktreeRemovalFailure, WorktreeRemovalRecord } from './worktree-removal-records'
import { worktreeCheckoutExists } from './worktree-removal-table'

/** Keep retryable state only for moved-aside trash, already-gone folders, or still-registered checkouts; never record an unregistered delete of the original path. */
export async function failureLeftByGit(
  record: WorktreeRemovalRecord,
  error: unknown
): Promise<WorktreeRemovalFailure | undefined> {
  const message = error instanceof Error ? error.message : String(error)
  const failedAt = Date.now()
  const finalizing = record.failure?.needsFinalization === true
  if (!(await worktreeCheckoutExists(record.worktreePath))) {
    return finalizing ? { message, failedAt, needsFinalization: true } : undefined
  }
  const failure = {
    message: message.replace(
      /(?:, then| and) delete again\.$/,
      () =>
        `, then retry deletion. If you removed the folder at ${record.worktreePath} yourself, retry deletion to finish cleanup.`
    ),
    failedAt
  }
  if (record.trashPath) {
    return failure
  }
  if (!(await worktreeCheckoutExists(record.worktreePath))) {
    return failure
  }
  try {
    const registered = await registeredRemovalCheckout(record)
    if (registered) {
      if (finalizing) {
        return undefined
      }
      return isRecordedCheckout(registered, record) ? { ...failure, message } : undefined
    }
    if (!(await isUnregisteredRemovalLeftover(record.repoPath, record.worktreePath))) {
      return undefined
    }
    if (finalizing || process.platform === 'darwin' || process.platform === 'linux') {
      return {
        ...failure,
        message: /\bENOTEMPTY\b|directory not empty/i.test(message)
          ? `${message} Stop any jobs still writing to the workspace. Remove the remaining folder and retry to finish cleanup.`
          : failure.message,
        needsFinalization: true
      }
    }
  } catch (error) {
    console.warn(`[worktrees] could not inspect failed removal of ${record.worktreePath}`, error)
    return finalizing ? { ...failure, needsFinalization: true } : failure
  }
  await finishGitSideOfFailedRemoval(record, cleanupPushTargetRemote)
  return failure
}

/** Finish branch/remote cleanup; the failed record retains the folder for the user to remove. */
async function finishGitSideOfFailedRemoval(
  record: WorktreeRemovalRecord,
  cleanupPushTargetRemote: (() => Promise<void>) | undefined
): Promise<void> {
  try {
    // Repo-wide prune could unregister unrelated checkouts on temporarily unmounted drives.
    await deleteBranchOfUnregisteredWorktree(
      record.repoPath,
      record.worktreePath,
      record.deleteBranch && record.branch ? { name: record.branch, head: record.head } : null
    )
  } catch (error) {
    console.warn(`[worktrees] could not delete the branch of ${record.worktreePath}`, error)
  }
  try {
    await cleanupPushTargetRemote?.()
  } catch (error) {
    console.warn(`[worktrees] could not clean up the push target of ${record.worktreePath}`, error)
  }
}
