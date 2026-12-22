import { describe, expect, it } from 'vitest'
import type { DailyAgentActivitySnapshot } from '../../../../shared/diagnostics/process-stats-types'
import { dailyActivityDays } from './daily-agent-activity-days'

describe('daily activity chart dates', () => {
  it('leaves historical gaps unknown, marks the cutover and fills measured idle days', () => {
    const snapshot: DailyAgentActivitySnapshot = {
      today: '2026-09-12',
      trackingSince: '2026-09-10',
      historySince: '2026-09-08',
      importStatus: 'idle',
      measured: [{ day: '2026-09-11', agentsStarted: 3, workMs: 5_000 }],
      estimate: { incomplete: false, days: [{ day: '2026-09-08', agentsStarted: 2, workMs: null }] }
    }
    expect(dailyActivityDays(snapshot, 'all')).toEqual([
      { day: '2026-09-08', agentsStarted: 2, workMs: null, coverage: 'estimated' },
      { day: '2026-09-09', agentsStarted: null, workMs: null, coverage: 'missing' },
      { day: '2026-09-10', agentsStarted: 0, workMs: 0, coverage: 'partial' },
      { day: '2026-09-11', agentsStarted: 3, workMs: 5_000, coverage: 'measured' },
      { day: '2026-09-12', agentsStarted: 0, workMs: 0, coverage: 'measured' }
    ])
    expect(dailyActivityDays({ ...snapshot, historySince: '2026-01-01' }, '90d')).toHaveLength(90)
  })
})
