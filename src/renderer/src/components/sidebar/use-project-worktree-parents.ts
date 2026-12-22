import { useEffect, useMemo, useState } from 'react'
import { getRepoExecutionHostId } from '../../../../shared/execution-host'
import {
  watchRuntimeRepoBaseRefDefault,
  searchRuntimeRepoBaseRefDetails
} from '@/runtime/runtime-repo-client'
import { installWindowVisibilityTimeoutPoller } from '@/lib/window-visibility-timeout-poller'
import { REPO_SEARCH_REFS_MAX_LIMIT } from '../../../../shared/repo-search-limits'
import {
  readProjectBaseRefCatalog,
  updateProjectBaseRefCatalog,
  unambiguousLocalBranches
} from './project-base-ref-catalog'
import type { SidebarListModelArgs } from './worktree-list/listing/sidebar-list-model'
import { buildProjectWorktreeParents, projectBaseRefKey } from './project-worktree-parents'

/** Refresh host-scoped defaults and ref namespaces without per-workspace Git calls. */
export function useProjectWorktreeParents(
  args: Pick<
    SidebarListModelArgs,
    | 'groupBy'
    | 'repos'
    | 'allWorktrees'
    | 'worktreeLineageById'
    | 'projectGrouping'
    | 'defaultHostId'
  >
) {
  const [catalog, setCatalog] = useState(readProjectBaseRefCatalog)
  const enabled = args.groupBy === 'repo'
  const membershipKey = args.allWorktrees
    .map((row) => `${row.id}\0${row.branch}\0${row.baseRef ?? ''}`)
    .join('\n')
  useEffect(() => {
    if (!enabled) {
      return
    }
    let cancelled = false
    let revision = 0
    let disposers: (() => void)[] = []
    const refresh = () => {
      const currentRevision = ++revision
      disposers.forEach((dispose) => dispose())
      disposers = args.repos
        .filter((repo) => repo.kind !== 'folder')
        .map((repo) => {
          const host = getRepoExecutionHostId(repo)
          return watchRuntimeRepoBaseRefDefault(host, repo.id, {
            onResult: ({ defaultBaseRef, refusedWslDistro }) => {
              if (cancelled || refusedWslDistro) {
                return
              }
              const key = projectBaseRefKey(host, repo.id)
              void searchRuntimeRepoBaseRefDetails(
                host,
                repo.id,
                '',
                REPO_SEARCH_REFS_MAX_LIMIT
              ).then(
                (refs) => {
                  if (
                    !cancelled &&
                    revision === currentRevision &&
                    updateProjectBaseRefCatalog(key, defaultBaseRef, unambiguousLocalBranches(refs))
                  ) {
                    setCatalog(readProjectBaseRefCatalog())
                  }
                },
                (error: unknown) => console.warn('Could not read the sidebar branch catalog', error)
              )
            },
            onError: (error) => console.warn('Could not read the sidebar project base', error)
          })
        })
    }
    const stopPolling = installWindowVisibilityTimeoutPoller({
      run: refresh,
      getDelayMs: () => 60_000,
      cooldownMs: 1000
    })
    return () => {
      cancelled = true
      stopPolling()
      disposers.forEach((dispose) => dispose())
    }
  }, [args.repos, enabled, membershipKey])
  return useMemo(
    () =>
      enabled
        ? buildProjectWorktreeParents({
            worktrees: args.allWorktrees,
            repos: args.repos,
            lineageById: args.worktreeLineageById,
            projectGrouping: args.projectGrouping,
            defaultHostId: args.defaultHostId,
            ...catalog
          })
        : undefined,
    [
      enabled,
      args.allWorktrees,
      args.repos,
      args.worktreeLineageById,
      args.projectGrouping,
      args.defaultHostId,
      catalog
    ]
  )
}
