import { useMemo } from 'react'
import type { Repo } from '../../../../../../shared/repo-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { useProjectUncommittedChanges } from './use-project-uncommitted-changes'
import {
  useWorktreeBaseDivergence,
  type WorktreeBaseDivergence
} from './use-worktree-base-divergence'
import { useProjectActivityPolling } from './use-project-activity-polling'
import { useWorktreeUpstreamDivergence } from './use-worktree-upstream-divergence'
import { aggregateUpstreamDivergentRepoIds } from './worktree-upstream-divergence-targets'
import type { GitUpstreamStatus } from '../../../../../../shared/git/status/git-status-types'

/** Uncommitted-change dots, ahead/behind counts against base and remote, and project activity
 *  for the sidebar rows. */
export function useWorktreeSidebarRepoSignals(args: {
  worktrees: readonly Worktree[]
  repoMap: ReadonlyMap<string, Repo>
}): {
  dirtyRepoIds: ReadonlySet<string>
  dirtyWorktreeIds: ReadonlySet<string>
  baseDivergenceByWorktreeId: ReadonlyMap<string, WorktreeBaseDivergence>
  upstreamStatusByWorktreeId: ReadonlyMap<string, GitUpstreamStatus>
  upstreamDivergentRepoIds: ReadonlySet<string>
} {
  // Why the full worktree list and not the rows: rows omit everything under a collapsed
  // project, which is precisely the case the dot exists for.
  const { dirtyRepoIds, dirtyWorktreeIds } = useProjectUncommittedChanges(args)
  const baseDivergenceByWorktreeId = useWorktreeBaseDivergence(args)
  const upstreamStatusByWorktreeId = useWorktreeUpstreamDivergence(args)
  const upstreamDivergentRepoIds = useMemo(
    () => aggregateUpstreamDivergentRepoIds(args.worktrees, upstreamStatusByWorktreeId),
    [args.worktrees, upstreamStatusByWorktreeId]
  )
  useProjectActivityPolling()
  return {
    dirtyRepoIds,
    dirtyWorktreeIds,
    baseDivergenceByWorktreeId,
    upstreamStatusByWorktreeId,
    upstreamDivergentRepoIds
  }
}
