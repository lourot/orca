import type {
  DailyAgentActivitySnapshot,
  EstimatedDailyAgentActivity
} from '../../../../shared/diagnostics/process-stats-types'

export type DailyActivityDay = EstimatedDailyAgentActivity & {
  coverage: 'measured' | 'estimated' | 'partial' | 'missing'
}

/** Calendar labels already belong to the stats host. UTC arithmetic preserves those labels. */
export function dailyActivityDays(
  snapshot: DailyAgentActivitySnapshot,
  range: '90d' | 'all'
): DailyActivityDay[] {
  const today = new Date(`${snapshot.today}T00:00:00Z`)
  const start = new Date(today)
  start.setUTCDate(start.getUTCDate() - 89)
  const first = snapshot.historySince ?? snapshot.trackingSince
  if (Number.isNaN(start.getTime())) {
    return []
  }
  const cutoff = start.toISOString().slice(0, 10)
  const firstVisible = range === 'all' || first > cutoff ? first : cutoff
  const measured = new Map(snapshot.measured.map((day) => [day.day, day]))
  const estimated = new Map(snapshot.estimate?.days.map((day) => [day.day, day]))
  const days: DailyActivityDay[] = []
  const date = new Date(`${firstVisible}T00:00:00Z`)
  for (; date <= today; date.setUTCDate(date.getUTCDate() + 1)) {
    const day = date.toISOString().slice(0, 10)
    if (day >= snapshot.trackingSince) {
      days.push({
        ...(measured.get(day) ?? { day, agentsStarted: 0, workMs: 0 }),
        coverage: day === snapshot.trackingSince ? 'partial' : 'measured'
      })
    } else {
      const estimate = estimated.get(day)
      days.push({
        ...(estimate ?? { day, agentsStarted: null, workMs: null }),
        coverage: estimate ? 'estimated' : 'missing'
      })
    }
  }
  return days
}
