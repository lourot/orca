import type { Store } from '../persistence/loading-store/store'
import { loadKnownUsageWorktreesByRepo } from '../usage/worktree-attribution/usage-worktree-metadata'
import { createWorktreeRefs } from '../usage/worktree-attribution/usage-worktree-refs'
import type { StatsCollector } from './collector'

/** Limit the worker import to workspace paths known to this stats host. */
export function startHostDailyActivityImport(
  stats: StatsCollector,
  store: Pick<Store, 'getRepos' | 'getAllWorktreeMeta'>
) {
  return stats.startDailyActivityImport(async (range) => {
    const { importDailyActivityViaUsageWorker } =
      await import('../usage/scan-worker/usage-scan-worker-spawn')
    const repos = store.getRepos()
    // Live worktrees only: the remembered removed ones live in the usage backend's history.
    const source = {
      getAllWorktreeMeta: () => store.getAllWorktreeMeta(),
      getRememberedWorktreeDisplayNames: () => new Map<string, string>()
    }
    const worktrees = createWorktreeRefs(repos, loadKnownUsageWorktreesByRepo(source, repos))
    return importDailyActivityViaUsageWorker({ ...range, worktrees })
  })
}
