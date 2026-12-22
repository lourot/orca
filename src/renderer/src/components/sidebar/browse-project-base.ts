import {
  normalizeRuntimePathForComparison,
  relativePathInsideRoot
} from '../../../../shared/file-access/cross-platform-path'
import { getRepoExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { Worktree } from '../../../../shared/worktree/types'
import type { BrowseAddedRepo } from './project-admission/dialog/add-repo-dialog-types'
import { getProjectWorktreesForHost } from './project-admission/completion/project-added-default-checkout'

/** Suggest the selected checkout's branch, never a sibling checkout's branch. */
export function suggestBrowseProjectBase(
  { repo, selectedPath }: BrowseAddedRepo,
  worktrees: readonly Worktree[]
): string | undefined {
  if (repo.worktreeBaseRef) {
    return repo.worktreeBaseRef
  }
  const owned = getProjectWorktreesForHost(worktrees, getRepoExecutionHostId(repo))
  const checkout =
    owned
      .filter((worktree) => relativePathInsideRoot(worktree.path, selectedPath) !== null)
      .sort((left, right) => right.path.length - left.path.length)[0] ??
    // Registration resolves symlink aliases and subfolders to this checkout's Git root.
    owned.find(
      (worktree) =>
        normalizeRuntimePathForComparison(worktree.path) ===
        normalizeRuntimePathForComparison(repo.path)
    )
  return checkout?.branch.replace(/^refs\/heads\//, '') || undefined
}
