import type { CommandSpec } from '../args'
import { GLOBAL_FLAGS } from '../args'

export const WORKTREE_SET_COMMAND_SPEC: CommandSpec = {
  path: ['worktree', 'set'],
  summary: 'Update Orca metadata for a worktree',
  usage:
    'orca worktree set --worktree <selector> [--display-name <name>] [--issue <number|null>] [--pr <number|null>] [--linear-issue <identifier-or-url|null>] [--gitlab-issue <number-or-url|null>] [--gitlab-mr <number-or-url|null>] [--comment <text>] [--workspace-status <id>] [--unread|--read] [--tag <name>]... [--untag <name>]... [--tags <a,b|null>] [--parent-worktree <selector>|--no-parent] [--base-ref <ref>|--no-base-ref] [--json]',
  allowedFlags: [
    ...GLOBAL_FLAGS,
    'worktree',
    'display-name',
    'tag',
    'untag',
    'tags',
    'issue',
    'pr',
    'linear-issue',
    'gitlab-issue',
    'gitlab-mr',
    'comment',
    'workspace-status',
    'unread',
    'read',
    'parent-worktree',
    'no-parent',
    'base-ref',
    'no-base-ref'
  ],
  notes: [
    'Workspace status ids match the board columns (defaults: todo, in-progress, in-review, completed); custom statuses use their configured id.',
    'Pass --comment "" (or --comment=) to clear the comment.',
    'Pass --linear-issue null to clear the Linear issue link.',
    'Pass --pr null, --gitlab-issue null, or --gitlab-mr null to clear only the matching link.',
    'Each link flag updates its own field and leaves unrelated links unchanged. GitLab URLs must match the stored source project or remote; they cannot select a foreign project.',
    'Tags label workspaces for the sidebar filter. --tag and --untag repeat and keep the other tags; --tags a,b replaces the whole set, and --tags null clears it. Tags match case-insensitively.',
    '--base-ref sets the ref this worktree compares, rebases and opens reviews against, and must resolve on its host; --no-base-ref drops it so the repo default applies. Orca also moves it automatically when the branch it names is deleted.'
  ],
  repeatableFlags: ['tag', 'untag'],
  examples: [
    'orca worktree set --worktree active --linear-issue STA-335 --json',
    'orca worktree set --worktree active --linear-issue null --json',
    'orca worktree set --worktree active --comment "" --json',
    'orca worktree set --worktree active --workspace-status in-review --unread --json',
    'orca worktree set --worktree active --tag billing --tag api --json',
    'orca worktree set --worktree active --tags null --json',
    'orca worktree set --worktree active --base-ref feature/api --json'
  ]
}
