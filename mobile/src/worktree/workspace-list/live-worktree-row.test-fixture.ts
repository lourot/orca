import type { Worktree } from './workspace-list-types'

/** A phone list row as a live host read returns it; tests override what they assert on. */
export function liveRow(overrides: Partial<Worktree> & Pick<Worktree, 'worktreeId'>): Worktree {
  return {
    repoId: 'orca',
    repo: 'orca',
    branch: overrides.worktreeId,
    displayName: overrides.worktreeId,
    path: `/w/${overrides.worktreeId}`,
    liveTerminalCount: 0,
    hasAttachedPty: false,
    unread: false,
    isPinned: false,
    linkedPR: null,
    ...overrides
  }
}
