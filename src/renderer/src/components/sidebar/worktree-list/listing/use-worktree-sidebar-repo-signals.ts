import type { MobileGitComparison } from '../../../../../../shared/sidebar-list/catalog/mobile-project-sections-contract'
import { formatSourceControlRefLabel } from '../../../right-sidebar/source-control/panel/branch-context-stats'
import { scheduleRuntimeGraphSync } from '@/runtime/sync-runtime-graph/graph-sync-scheduler'
import { updateMobileGitSignals } from '@/runtime/sync-runtime-graph/project-section-catalog'
import {
  LOCAL_EXECUTION_HOST_ID,
  isRepoOnCatalogHost
} from '../../../../../../shared/execution-host/execution-host'
import { useEffect, useMemo } from 'react'
import type { Repo } from '../../../../../../shared/repository/repo-types'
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
  const { baseDivergenceByWorktreeId, mobileBases } = useWorktreeBaseDivergence(args)
  const upstreamStatusByWorktreeId = useWorktreeUpstreamDivergence(args)
  const upstreamDivergentRepoIds = useMemo(
    () => aggregateUpstreamDivergentRepoIds(args.worktrees, upstreamStatusByWorktreeId),
    [args.worktrees, upstreamStatusByWorktreeId]
  )
  useEffect(() => {
    const signals = args.worktrees.flatMap((row) => {
      const repo = args.repoMap.get(row.repoId)
      if (
        !repo ||
        !isRepoOnCatalogHost(repo) ||
        row.isArchived ||
        row.isBare ||
        (row.hostId && row.hostId !== LOCAL_EXECUTION_HOST_ID)
      ) {
        return []
      }
      const status = upstreamStatusByWorktreeId.get(row.id)
      const ahead = !!status?.hasUpstream && status.ahead > 0
      const dirty = dirtyWorktreeIds.has(row.id)
      const base = mobileBases.get(row.id)
      const counts = row.isMainWorktree ? status : base
      const ref = row.isMainWorktree
        ? status?.hasUpstream
          ? status.upstreamName
          : undefined
        : base?.baseRef
      const comparison: MobileGitComparison | undefined =
        ref && counts && (counts.ahead > 0 || counts.behind > 0)
          ? {
              kind: row.isMainWorktree ? 'remote' : 'base',
              target: formatSourceControlRefLabel(ref),
              ahead: counts.ahead,
              behind: counts.behind
            }
          : undefined
      return dirty || ahead || comparison
        ? [
            {
              worktreeId: row.id,
              instanceId: row.instanceId,
              repoId: row.repoId,
              dirty,
              ahead,
              comparison
            }
          ]
        : []
    })
    if (updateMobileGitSignals(signals)) {
      scheduleRuntimeGraphSync()
    }
  }, [args.worktrees, args.repoMap, dirtyWorktreeIds, upstreamStatusByWorktreeId, mobileBases])
  useProjectActivityPolling()
  return {
    dirtyRepoIds,
    dirtyWorktreeIds,
    baseDivergenceByWorktreeId,
    upstreamStatusByWorktreeId,
    upstreamDivergentRepoIds
  }
}
