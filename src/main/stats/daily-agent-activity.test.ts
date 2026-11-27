import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initStatsPath, StatsCollector } from './collector'
import { splitDailyAgentWork } from './daily-agent-activity'

const HOUR = 3_600_000

describe('daily agent activity', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'orca-daily-activity-'))
    initStatsPath(dir)
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 8, 10, 8))
  })

  afterEach(() => {
    vi.useRealTimers()
    rmSync(dir, { recursive: true, force: true })
  })

  it('splits overlapping intervals by calendar day and restores the same buckets after restart', async () => {
    const collector = new StatsCollector()
    collector.onAgentStart('one', +new Date(2026, 8, 10, 23))
    collector.onAgentStart('two', +new Date(2026, 8, 11, 0))
    collector.onAgentStop('one', +new Date(2026, 8, 11, 2))
    collector.onAgentStop('two', +new Date(2026, 8, 11, 3))
    collector.onAgentStop('unknown', +new Date(2026, 8, 11, 4))
    vi.setSystemTime(new Date(2026, 8, 12, 8))
    await collector.flushAsync()

    const restored = new StatsCollector()
    expect(restored.getDailyActivity()).toMatchObject({
      today: '2026-09-12',
      trackingSince: '2026-09-10',
      historySince: null,
      measured: [
        { day: '2026-09-10', agentsStarted: 1, workMs: HOUR },
        { day: '2026-09-11', agentsStarted: 1, workMs: 5 * HOUR }
      ]
    })
    expect(restored.getSummary()).toMatchObject({
      totalAgentsSpawned: 2,
      totalAgentTimeMs: 6 * HOUR
    })
  })

  it('uses local midnight after a daylight saving transition', () => {
    const from = +new Date(2026, 2, 8)
    const midnight = +new Date(2026, 2, 9)
    const buckets: [string, number][] = []
    splitDailyAgentWork(from, midnight + HOUR, (day, ms) => buckets.push([day, ms]))
    expect(buckets).toEqual([
      ['2026-03-08', midnight - from],
      ['2026-03-09', HOUR]
    ])
  })

  it('keeps existing lifetime totals and the last estimate when an import retry fails', async () => {
    const since = +new Date(2026, 8, 8, 12)
    writeFileSync(
      join(dir, 'orca-stats.json'),
      JSON.stringify({
        schemaVersion: 1,
        events: [],
        aggregates: { totalAgentsSpawned: 10, totalAgentTimeMs: HOUR, firstEventAt: since }
      })
    )
    const collector = new StatsCollector()
    const estimate = {
      days: [{ day: '2026-09-09', agentsStarted: 1, workMs: HOUR }],
      incomplete: false
    }
    const scan = vi.fn().mockResolvedValue(estimate)
    expect(collector.startDailyActivityImport(scan).importStatus).toBe('running')
    collector.startDailyActivityImport(scan)
    await vi.waitFor(() => expect(collector.getDailyActivity().estimate).toEqual(estimate))
    expect(scan).toHaveBeenCalledExactlyOnceWith({ from: since, before: +new Date(2026, 8, 10) })

    collector.startDailyActivityImport(() => Promise.reject(new Error('worker unavailable')))
    await vi.waitFor(() => expect(collector.getDailyActivity().importStatus).toBe('failed'))
    await collector.flushAsync()

    const restored = new StatsCollector()
    expect(restored.getDailyActivity()).toMatchObject({
      estimate,
      measured: [],
      historySince: '2026-09-08'
    })
    expect(restored.getSummary()).toMatchObject({ totalAgentsSpawned: 10, totalAgentTimeMs: HOUR })
  })
})
