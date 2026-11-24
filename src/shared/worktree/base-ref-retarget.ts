/** A worktree whose base Orca moves; `baseRef: undefined` clears the override so the repo default applies. */
export type BaseRefRetarget = { worktreeId: string; baseRef: string | undefined }

/** True when `baseRef` names the local branch itself (`X` or `refs/heads/X`), not a remote copy that can outlive it. */
export function baseRefNamesLocalBranch(baseRef: string, branch: string): boolean {
  const ref = baseRef.trim()
  const name = branch.trim().replace(/^refs\/heads\//, '')
  return name.length > 0 && (ref === name || ref === `refs/heads/${name}`)
}

/**
 * Worktrees based on a just-deleted local branch move to the deleted worktree's own base, so a stack
 * C on B on A becomes C on A when B goes; without a usable grandparent they fall back to the repo default.
 */
export function planBaseRefRetargets(input: {
  deletedBranch: string
  removedWorktreeId?: string
  removedBaseRef?: string
  candidates: readonly { worktreeId: string; baseRef?: string }[]
}): BaseRefRetarget[] {
  const removedBaseRef = input.removedBaseRef?.trim()
  const replacement =
    removedBaseRef && !baseRefNamesLocalBranch(removedBaseRef, input.deletedBranch)
      ? removedBaseRef
      : undefined
  return input.candidates
    .filter(
      (candidate) =>
        candidate.worktreeId !== input.removedWorktreeId &&
        candidate.baseRef !== undefined &&
        baseRefNamesLocalBranch(candidate.baseRef, input.deletedBranch)
    )
    .map((candidate) => ({ worktreeId: candidate.worktreeId, baseRef: replacement }))
}
