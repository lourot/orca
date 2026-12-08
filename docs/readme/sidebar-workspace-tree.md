# Workspace tree in the project sidebar

When the sidebar is grouped by project, workspaces follow a tree. Each parent appears before its children, with the existing small indentation at each level. The selected sort applies to roots and siblings, so a family stays together.

## Choosing the parent

An explicitly chosen Orca parent takes precedence: one set with Set Parent Worktree…, the new-workspace parent picker or `orca worktree create --parent`. If that parent is on another execution host or in another displayed project section, the base-branch parent below applies instead.

Otherwise the followed local base branch decides. Orca uses the worktree's base override, then the project's configured base, then its default base. A commit-only worktree pin falls back to the project base, as it does for the ahead/behind counts.

If another worktree in the same repository checks out that local branch, it becomes the display parent. For example, a workspace following `feature/base` appears beneath the workspace checking out `refs/heads/feature/base`. Remote refs remain distinct: `origin/main` does not mean the local `main` branch. Slash-containing short names require a confirmed local namespace without a colliding remote alias; qualified local refs are unambiguous.

When there is no matching Git worktree, a valid inferred Orca parent, such as one recorded from an agent's terminal context, is used instead. Both kinds of parent must belong to the same execution host and displayed project section. Missing, archived, ambiguous and cyclic parents leave the workspace at the project root. Folder workspaces retain their existing placement.

Project defaults and ambiguous branch names are read through the existing host-routed APIs. The catalog refreshes when workspace branches or base refs change, on window focus, and once a minute while the window is visible. Failed reads keep the last confirmed catalog. A stopped WSL distro is not started for this lookup.

## Display and interaction

Each workspace has its own card surface. Children appear below their parent with 32 pixels of indentation per level, outside its card; selecting or hovering a child does not highlight the whole family. Solid one-pixel trunks start below the parent's activity indicator. Each middle child leaves the straight trunk with a straight tick; the final child ends in a rounded elbow. Ancestor trunks continue through deeper descendants while siblings remain below. Guides of the dragged rows hide while dragging.

Every sidebar workspace card has a barely visible gray background and faint border at rest. Hover and selection retain their stronger existing highlights.

The tree is a projection, not a change to Git or stored Orca lineage. It has separate collapse preferences. Filtering can retain a child's eligible ancestors, and reveal and keyboard actions expand the displayed tree. Explicit project and host filters still bound the result.

Manual drag ordering remains available. Nesting and unnesting drops are disabled in project grouping; use Set Parent Worktree… to nest explicitly, or change a followed base through the existing base-ref controls. Display descendants do not change which workspaces a delete, cleanup or lineage action targets.

Pinned placement, other grouping modes and the Workspace Board retain their existing behavior. An ancestor outside a displayed section does not pull the child out of its project.

## Sidebar width

Drag the divider just inside the sidebar's right edge, or press Left or Right Arrow while the divider has keyboard focus. The sidebar scrollbar and the terminal's first column remain separate targets. The width range is 220 to 800 pixels, with a default of 280 pixels. The chosen width survives restart.
