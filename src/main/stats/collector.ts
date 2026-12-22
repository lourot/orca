import { join } from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import type {
  DailyAgentActivitySnapshot,
  ProjectActivity,
  StatsSummary
} from '../../shared/diagnostics/process-stats-types'
import type { StatsEvent, StatsAggregates, StatsFile } from './types'
import { selectRecentAgentStarts, summarizeProjectActivity } from './project-activity'
import { loadStatsFile, STATS_SCHEMA_VERSION } from './stats-file-loader'
import { AtomicSnapshotWriter } from '../persistence/atomic-snapshot-writer'
import { getLocalUsageDay } from '../usage/reporting/range-query/usage-calendar-range'
import {
  loadDailyAgentActivity,
  measuredActivityDay,
  splitDailyAgentWork,
  type StoredDailyAgentActivity
} from './daily-agent-activity'

// Bound persistent PR dedup URLs at 2000 (~100KB) across long-lived installs.
const MAX_COUNTED_PRS = 2_000
// Stats are infrequent and UI-insensitive; batch writes more loosely than the main Store.
const DEBOUNCE_MS = 5_000

// Capture after userData overrides and before app naming can change its path.
let _statsFile: string | null = null

/** Use the app environment because plain-Node orcad records stats too (#31112). */
export function initStatsPath(userDataPath = getAppEnvironment().getPath('userData')): string {
  _statsFile = join(userDataPath, 'orca-stats.json')
  return _statsFile
}

function getStatsFile(): string {
  return _statsFile ?? initStatsPath()
}

export class StatsCollector {
  private aggregates: StatsAggregates
  private dailyActivity: StoredDailyAgentActivity
  private dailyImportStatus: DailyAgentActivitySnapshot['importStatus'] = 'idle'
  private liveAgents = new Map<string, number>()
  private writeTimer: ReturnType<typeof setTimeout> | null = null
  private readonly snapshotWriter = new AtomicSnapshotWriter(getStatsFile)
  /** Set by flushAsync so the quit flush is the final write; see scheduleSave. */
  private quitFlushStarted = false
  private quitFlushPromise: Promise<void> | null = null
  // Notify star-nag without cyclic imports or coupling the collector to its consumer.
  private agentStartListeners: ((totalAgentsSpawned: number) => void)[] = []

  constructor() {
    const data = loadStatsFile(getStatsFile())
    this.aggregates = data.aggregates
    const storedActivity = this.aggregates.dailyActivity
    this.dailyActivity = loadDailyAgentActivity(storedActivity, Date.now())
    this.aggregates.dailyActivity = this.dailyActivity
    // Seeded once from a pre-#35544 event log; the compaction below then drops that log.
    this.aggregates.recentAgentStarts = selectRecentAgentStarts(
      this.aggregates.recentAgentStarts ?? data.events ?? [],
      Date.now()
    )
    // Compact pre-#35544 files so later boots stop parsing the legacy event log.
    if (!storedActivity || (Array.isArray(data.events) && data.events.length > 0)) {
      this.scheduleSave()
    }
  }

  onAgentStarted(listener: (totalAgentsSpawned: number) => void): () => void {
    this.agentStartListeners.push(listener)
    return () => {
      this.agentStartListeners = this.agentStartListeners.filter((l) => l !== listener)
    }
  }

  getTotalAgentsSpawned(): number {
    return this.aggregates.totalAgentsSpawned
  }

  /** Folds the event into aggregates; no consumer reads raw events, so they are not retained (#35544). */
  record(event: StatsEvent): void {
    this.updateAggregates(event)
    this.scheduleSave()
  }

  // Balance lifecycle events per pane session key; unmatched stops must not count.

  onAgentStart(sessionKey: string, at: number, repoId?: string, worktreeId?: string): void {
    this.liveAgents.set(sessionKey, at)
    this.record({
      type: 'agent_start',
      at,
      repoId,
      worktreeId,
      meta: { sessionKey }
    })
  }

  onAgentStop(sessionKey: string, at: number): void {
    const startAt = this.liveAgents.get(sessionKey)
    if (startAt === undefined) {
      return
    }
    this.liveAgents.delete(sessionKey)
    const durationMs = Math.max(0, at - startAt)
    this.aggregates.totalAgentTimeMs += durationMs
    splitDailyAgentWork(Math.max(startAt, this.dailyActivity.startedAt), at, (day, ms) => {
      measuredActivityDay(this.dailyActivity, day).workMs += ms
    })
    this.record({
      type: 'agent_stop',
      at,
      meta: { sessionKey, durationMs }
    })
  }

  hasCountedPR(prUrl: string): boolean {
    return this.aggregates.countedPRs.includes(prUrl)
  }

  getSummary(): StatsSummary {
    return {
      totalAgentsSpawned: this.aggregates.totalAgentsSpawned,
      totalPRsCreated: this.aggregates.totalPRsCreated,
      totalAgentTimeMs: this.aggregates.totalAgentTimeMs,
      firstEventAt: this.aggregates.firstEventAt
    }
  }

  /** Historical imports and measured data own disjoint calendar dates. */
  private getEstimateRange(): { from: number; before: number } | null {
    const from = this.aggregates.firstEventAt
    const before = this.dailyActivity.historyEndsAt
    return from !== null && getLocalUsageDay(from) && from < before ? { from, before } : null
  }

  /** Admit one background import per host and publish successful replacements atomically. */
  startDailyActivityImport(
    scan: (range: {
      from: number
      before: number
    }) => Promise<NonNullable<DailyAgentActivitySnapshot['estimate']>>
  ): DailyAgentActivitySnapshot {
    const range = this.getEstimateRange()
    if (range && !this.quitFlushStarted && this.dailyImportStatus !== 'running') {
      this.dailyImportStatus = 'running'
      void Promise.resolve()
        .then(() => scan(range))
        .then((estimate) => {
          this.dailyImportStatus = 'idle'
          if (!this.quitFlushStarted) {
            this.dailyActivity.estimate = estimate
            this.scheduleSave()
          }
        })
        .catch(() => {
          this.dailyImportStatus = 'failed'
        })
    }
    return this.getDailyActivity()
  }

  /** Return sparse daily totals and the boundaries needed to distinguish zero from missing. */
  getDailyActivity(now = Date.now()): DailyAgentActivitySnapshot {
    const range = this.getEstimateRange()
    return {
      today: getLocalUsageDay(now) ?? this.dailyActivity.startedDay,
      trackingSince: this.dailyActivity.startedDay,
      historySince: range ? getLocalUsageDay(range.from) : null,
      importStatus: this.dailyImportStatus,
      measured: Object.values(this.dailyActivity.measured),
      estimate: this.dailyActivity.estimate
    }
  }

  getProjectActivity(now = Date.now()): Record<string, ProjectActivity> {
    return summarizeProjectActivity(this.aggregates.recentAgentStarts ?? [], now)
  }

  /** Repeated before-quit passes must remain safe; retain in-memory state so later activity can be flushed again. */
  flush(): void {
    if (this.quitFlushStarted) {
      return
    }
    this.closeOutLiveAgents()
    this.cancelPendingSave()
    this.snapshotWriter.writeSync(() => this.serialize())
  }

  /** Write off-thread so stalled network mounts cannot freeze main. Close agents synchronously before killAllPty skips runtime exit callbacks; never reject the quit barrier. */
  flushAsync(): Promise<void> {
    if (this.quitFlushPromise) {
      return this.quitFlushPromise
    }
    this.quitFlushStarted = true
    this.closeOutLiveAgents()
    this.cancelPendingSave()
    this.quitFlushPromise = this.enqueueWrite().catch((err) => {
      console.error('[stats] Failed to flush stats:', err)
    })
    return this.quitFlushPromise
  }

  private closeOutLiveAgents(): void {
    const now = Date.now()
    const liveSessionKeys = Array.from(this.liveAgents.keys())
    for (const sessionKey of liveSessionKeys) {
      this.onAgentStop(sessionKey, now)
    }
  }

  private updateAggregates(event: StatsEvent): void {
    if (this.aggregates.firstEventAt === null) {
      this.aggregates.firstEventAt = event.at
    }

    switch (event.type) {
      case 'agent_start':
        this.aggregates.totalAgentsSpawned++
        if (event.at >= this.dailyActivity.startedAt) {
          const day = getLocalUsageDay(event.at)
          if (day) {
            measuredActivityDay(this.dailyActivity, day).agentsStarted++
          }
        }
        this.aggregates.recentAgentStarts = selectRecentAgentStarts(
          [...(this.aggregates.recentAgentStarts ?? []), event],
          Date.now()
        )
        // Notify after increment and isolate listeners so observer failures cannot lose persisted events.
        for (const listener of this.agentStartListeners) {
          try {
            listener(this.aggregates.totalAgentsSpawned)
          } catch (err) {
            console.error('[stats] agent-start listener threw:', err)
          }
        }
        break
      case 'pr_created':
        this.aggregates.totalPRsCreated++
        if (event.meta?.prUrl) {
          this.aggregates.countedPRs.push(String(event.meta.prUrl))
          // Trim oldest dedup URLs while preserving the aggregate total; only very old PR lookup coverage is lost.
          if (this.aggregates.countedPRs.length > MAX_COUNTED_PRS) {
            this.aggregates.countedPRs = this.aggregates.countedPRs.slice(-MAX_COUNTED_PRS)
          }
        }
        break
      // onAgentStop already counts duration; do not add it twice.
      case 'agent_stop':
        break
    }
  }

  private scheduleSave(): void {
    // After final quit flush, no unawaited debounce write may race teardown/rename.
    if (this.quitFlushStarted) {
      return
    }
    if (this.writeTimer) {
      return
    }
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null
      void this.enqueueWrite().catch((err) => {
        console.error('[stats] Failed to write stats:', err)
      })
    }, DEBOUNCE_MS)
  }

  private cancelPendingSave(): void {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer)
      this.writeTimer = null
    }
  }

  private serialize(): string {
    // Empty events keeps the v1 file shape for older builds and external readers.
    const file: StatsFile = {
      schemaVersion: STATS_SCHEMA_VERSION,
      events: [],
      aggregates: this.aggregates
    }
    return JSON.stringify(file)
  }

  private enqueueWrite(): Promise<void> {
    return this.snapshotWriter.write(() => this.serialize())
  }
}
