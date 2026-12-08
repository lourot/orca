# Sidebar remote ahead/behind line

A sidebar workspace card can show a second indented line, with a cloud icon, below the
[base divergence line](worktree-base-retarget.md). It names the branch's remote-tracking branch
(for example `origin/feature-a`) and how many commits the branch is behind (`↓`) and ahead of (`↑`) it.

- **No fetch.** The counts compare `HEAD` with the remote-tracking ref as of the last fetch,
  through the same `git:upstreamStatus` read Source Control uses. A fetch from Source Control,
  a terminal or another tool updates them.
- **Which worktrees.** Every local git worktree, the primary checkout included. Bare
  worktrees, folder workspaces and SSH or paired-host repos are skipped, as for the base line and
  the uncommitted-changes dot.
- **Freshness.** A background sweep runs every 60 seconds while the window is visible. When
  Source Control, a push, a pull or a fetch writes a newer status for a worktree, the card uses it
  at once.
- **When it is hidden.** No upstream, both counts zero, or the same ref and counts as the base line.
- **After a rebase.** The counts stay raw. When the remote-only commits are patch-equivalent to
  local ones, the tooltip says that a force-push replaces them.
- **Project dot.** A project header gets a blue dot, beside the yellow uncommitted-changes dot,
  when any of its worktrees is ahead of or behind its remote-tracking branch, collapsed projects
  included. It also lights when the card hides the remote line because the base line already shows
  the same counts. Workspace rows get no blue dot: the remote line already says which one.
- **Colour.** The git graph's ref blue (`--git-graph-ref`), mixed 70% with the muted foreground so
  it weighs about the same as the yellow base line. The project dot uses the same tint. Green and red mean line totals in Source Control.
