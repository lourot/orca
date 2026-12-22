import { delayUnlessAborted } from '../../shared/concurrency/abort-aware-delay'
import { throwIfSignalAborted } from '../../shared/concurrency/abort-signal-reason'
import { windowsLongPathGitArgs } from '../../shared/git/compatibility/windows-long-path-git-args'
import { gitExecFileAsync } from './command-runner/git-exec-file'
import {
  gitExecOptions,
  resolveWorktreeAddTimeoutMs,
  type GitWorktreeExecOptions
} from './worktrees/worktree-operation-options'

// Elapsed time, not "next wall-clock second": Git may stamp files in another clock domain (WSL).
const PREPARED_INDEX_SETTLE_DELAY_MS = 1100

/**
 * Rewrites a prepared checkout's index in a later second than its files. Git compares whole seconds,
 * so files written in the index's own second stay "racily clean" and the submit-time checkout would
 * re-read every one of them, which on-access antivirus can stretch to tens of seconds.
 */
export async function settlePreparedWorktreeIndex(
  worktreePath: string,
  options: GitWorktreeExecOptions = {}
): Promise<void> {
  await (options.signal
    ? delayUnlessAborted(PREPARED_INDEX_SETTLE_DELAY_MS, options.signal)
    : new Promise<void>((resolve) => setTimeout(resolve, PREPARED_INDEX_SETTLE_DELAY_MS)))
  throwIfSignalAborted(options.signal)
  try {
    await gitExecFileAsync(
      [...windowsLongPathGitArgs(worktreePath), 'update-index', '-q', '--refresh'],
      {
        ...gitExecOptions(worktreePath, options),
        timeout: options.timeout ?? resolveWorktreeAddTimeoutMs()
      }
    )
  } catch (error) {
    throwIfSignalAborted(options.signal)
    // Only an optimization: submit still works, it just re-reads the racily clean files.
    console.warn(`settlePreparedWorktreeIndex: index refresh failed for ${worktreePath}`, error)
  }
}
