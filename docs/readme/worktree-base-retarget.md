# Retargeting worktree bases when a base branch is deleted

A worktree's base ref decides what its Source Control diff, rebase-from-base and "behind base" count compare against. When the branch it names is deleted, Orca moves that worktree to a base that still exists, so the diff does not stop at "Base ref could not be resolved".

The sidebar shows the base branch and nonzero ahead/behind counts on a separate yellow line below the branch metadata, indented with a corner arrow. Long base names truncate while the counts remain visible.

## When Orca deletes the branch

Removing a worktree with its branch (the UI's delete, or `orca worktree rm --delete-branch`), and force-deleting a preserved branch, retarget every worktree of the same repo and host whose base ref is that local branch (`feature-a` or `refs/heads/feature-a`):

- The new base is the removed worktree's own base ref. A stack `C` on `B` on `A` becomes `C` on `A` when `B` goes.
- If the removed worktree had no base ref of its own, or the branch was force-deleted after its worktree was already gone, the override is cleared and the repo default applies.
- A base like `origin/feature-a` is left alone: the remote branch can outlive the local one.
- Nothing happens while the branch is kept, for example when Orca cannot prove it is merged.

The retarget runs on the host that ran the delete, before the removal is published, so clients see the new base in the same refresh. Lineage (the sidebar's parent links) is unchanged, and no branch is rebased.

## When the branch disappears outside Orca

A branch can also go without Orca: `git branch -D`, or a fetch that prunes a merged PR's remote branch. After a successful worktree scan of a local repo, Orca asks Git, in one `git cat-file --batch-check` call, whether each worktree's base ref still resolves. It runs at most once a minute per repo.

- Only a base Git reports as `missing` is cleared, so the repo default applies. Any other answer, or a failed Git run, leaves the base alone.
- The removed worktree's base is no longer known at this point, so a stack is not preserved: `C` on deleted `B` moves to the repo default, not to `A`.
- An SSH or paired-host repo is checked by the host that runs its Git, not by the client.

Renaming a branch looks like a deletion here: worktrees based on the old name fall back to the repo default.

## Setting a base by hand

`orca worktree set --worktree <selector> --base-ref <ref>` sets a worktree's own base ref, for example after restacking. The ref must resolve on the worktree's host. `--no-base-ref` drops it so the repo default applies.

## Reintegrate a worktree into its followed branch

Right-click a local worktree and choose **Rebase and merge into parent…**. The parent is the
local branch behind the ahead/behind counts, checked out in another worktree in the same
repository. The [project sidebar tree](sidebar-workspace-tree.md) uses that relationship before
falling back to recorded Orca lineage; changing its collapse state does not affect this action.

Orca rebases the child onto the parent and fast-forwards the parent to the child’s new tip.
Both checkouts must be clean. If the rebase conflicts, Orca aborts it and reports the result
in a toast. If the parent cannot fast-forward after the rebase succeeds, clear the error and
run the action again. The operation updates local branches only.
Let the operation finish before running Git commands against either checkout from a terminal.
