import type { StateCreator } from 'zustand'
import type { AppState } from '../../types'
import type { StatsSummary } from '../../../../../shared/process-stats-types'
import { buildProjectActivityViews, type ProjectActivityView } from '@/lib/project-activity-view'

export type StatsSlice = {
  statsSummary: StatsSummary | null
  /** The host Stats & Usage reads, picked with the Settings Host picker. */
  statsHost: RuntimeClientTarget
  /** Bumped on every new view (host switch, shown again, regained contact); work started under an older value stops and is dropped. */
  statsHostEpoch: number
  statsHostUsageSupport: StatsHostUsageSupport
  setStatsHost: (host: RuntimeClientTarget) => void
  /** Shown again, or contact came back: read the host again, keeping its numbers meanwhile. */
  renewStatsHostView: () => void
  fetchStatsSummary: () => Promise<void>
  /** Null until the first fetch succeeds; then projects absent from it had no recent agent turn. */
  projectActivityByRepoId: Record<string, ProjectActivityView> | null
  fetchProjectActivity: () => Promise<void>
}

export const createStatsSlice: StateCreator<AppState, [], [], StatsSlice> = (set, get) => ({
  statsSummary: null,
  projectActivityByRepoId: null,

    setStatsHost: (host) => {
      if (usageHostKey(get().statsHost) === usageHostKey(host)) {
        return
      }
      startView(host, {
        statsSummary: null,
        statsHostUsageSupport: 'checking',
        ...clearUsageProviderData()
      })
    },

    renewStatsHostView: () => startView(get().statsHost, {}),

    fetchStatsSummary: async () => {
      const host = get().statsHost
      const epoch = get().statsHostEpoch
      try {
        const summary =
          host.kind === 'local'
            ? await window.api.stats.getSummary()
            : await callRuntimeRpc<StatsSummary>(host, 'stats.summary')
        // An answer from an earlier view, even of the same host, is stale.
        if (get().statsHostEpoch === epoch) {
          // A host without a stats collector answers `{}`.
          set({ statsSummary: typeof summary?.totalAgentsSpawned === 'number' ? summary : null })
        }
      } catch (err) {
        if (get().statsHostEpoch === epoch) {
          console.error('Failed to fetch stats summary:', err)
        }
      }
    }
  },

  fetchProjectActivity: async () => {
    try {
      const views = buildProjectActivityViews(
        await window.api.stats.getProjectActivity(),
        Date.now()
      )
      // Why compare: this is polled, and a fresh object would re-render every project header.
      if (JSON.stringify(views) !== JSON.stringify(get().projectActivityByRepoId)) {
        set({ projectActivityByRepoId: views })
      }
    } catch (err) {
      console.error('Failed to fetch project activity:', err)
    }
  }
}
