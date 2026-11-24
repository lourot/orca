/** A local branch Orca deleted; `removedWorktreePath` is set when the delete followed that worktree's removal. */
export type LocalBranchDeletedEvent = {
  repoPath: string
  branchName: string
  removedWorktreePath?: string
}

type LocalBranchDeletedListener = (event: LocalBranchDeletedEvent) => void

const listeners = new Set<LocalBranchDeletedListener>()

/** Subscribe to Orca's own local branch deletions; returns the unsubscribe. */
export function onLocalBranchDeleted(listener: LocalBranchDeletedListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Notify synchronously, so listeners still see the removed worktree's metadata before its purge. */
export function emitLocalBranchDeleted(event: LocalBranchDeletedEvent): void {
  for (const listener of listeners) {
    try {
      listener(event)
    } catch (error) {
      // A listener failure must not turn a completed branch delete into a failed removal.
      console.warn(`[git] Local branch deletion listener failed for "${event.branchName}"`, error)
    }
  }
}
