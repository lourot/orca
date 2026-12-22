import type { DailyAgentActivitySnapshot } from '../../../../shared/diagnostics/process-stats-types'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { DailyAgentActivityPane } from './DailyAgentActivityPane'

const emptySnapshot: DailyAgentActivitySnapshot = {
  today: '2026-10-15',
  trackingSince: '2026-10-15',
  historySince: null,
  importStatus: 'idle',
  measured: [],
  estimate: null
}

const measured: DailyAgentActivitySnapshot = {
  ...emptySnapshot,
  trackingSince: '2026-10-10',
  measured: [
    { day: '2026-10-10', agentsStarted: 15, workMs: 24_060_000 },
    { day: '2026-10-11', agentsStarted: 20, workMs: 36_000_000 },
    { day: '2026-10-13', agentsStarted: 44, workMs: 108_000_000 },
    { day: '2026-10-14', agentsStarted: 106, workMs: 183_600_000 }
  ]
}

/** Reuse the pane with a local stats reply in the fixture's isolated renderer. */
function activityFixture(
  snapshot: DailyAgentActivitySnapshot | null,
  width: number,
  showValues = false
) {
  return defineFixture({
    width,
    setup() {
      window.api.stats.getDailyActivity = async () => snapshot
    },
    render: () => <DailyAgentActivityPane environmentId={null} available />,
    ...(showValues
      ? {
          interact: async (frame) => {
            const summary = frame.querySelector('summary')
            if (!summary) {
              throw new Error('Daily values are not visible')
            }
            summary.click()
            await new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
            )
          }
        }
      : {})
  })
}

export const empty = activityFixture(emptySnapshot, 420)
export const emptyWide = activityFixture(emptySnapshot, 800)
export const measuredDays = activityFixture(measured, 800)
export const measuredNarrow = activityFixture(measured, 420)
export const unavailable = activityFixture(null, 420)
export const unavailableWide = activityFixture(null, 800)
const estimated: DailyAgentActivitySnapshot = {
  ...measured,
  historySince: '2026-10-01',
  estimate: {
    incomplete: false,
    days: [
      { day: '2026-10-02', agentsStarted: 13, workMs: null },
      { day: '2026-10-03', agentsStarted: 9, workMs: 12_000_000 },
      { day: '2026-10-05', agentsStarted: 30, workMs: 27_000_000 },
      { day: '2026-10-06', agentsStarted: 40, workMs: 54_000_000 }
    ]
  }
}
export const estimatedAndMeasured = activityFixture(estimated, 420, true)
export const estimatedWide = activityFixture(estimated, 800)
