import type { Store } from '../persistence/loading-store/store'
import { loadKnownUsageWorktreesByRepo } from '../usage/usage-worktree-metadata'
import { createWorktreeRefs } from '../usage/usage-worktree-refs'
import type { StatsCollector } from './collector'

/** Limit the worker import to workspace paths known to this stats host. */
export function startHostDailyActivityImport(
  stats: StatsCollector,
  store: Pick<Store, 'getRepos' | 'getAllWorktreeMeta'>
) {
  return stats.startDailyActivityImport(async (range) => {
    const { importDailyActivityViaUsageWorker } = await import('../usage/usage-scan-worker-spawn')
    const repos = store.getRepos()
    const worktrees = createWorktreeRefs(repos, loadKnownUsageWorktreesByRepo(store, repos))
    return importDailyActivityViaUsageWorker({ ...range, worktrees })
  })
}
