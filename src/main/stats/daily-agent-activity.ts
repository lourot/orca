import {
  addLocalDays,
  startOfLocalDay
} from '../../shared/automations/scheduling/automation-cron-occurrence'
import type {
  DailyAgentActivitySnapshot,
  DailyAgentActivityTotals
} from '../../shared/diagnostics/process-stats-types'
import { getLocalUsageDay } from '../usage/reporting/range-query/usage-calendar-range'

export type StoredDailyAgentActivity = {
  startedAt: number
  startedDay: string
  historyEndsAt: number
  measured: Record<string, DailyAgentActivityTotals>
  estimate: DailyAgentActivitySnapshot['estimate']
}

/** Visit the portions of a half-open work interval that belong to each host calendar day. */
export function splitDailyAgentWork(
  startAt: number,
  stopAt: number,
  addWork: (day: string, durationMs: number) => void
): void {
  if (!getLocalUsageDay(stopAt)) {
    return
  }
  while (startAt < stopAt) {
    const day = getLocalUsageDay(startAt)
    const nextMidnight = addLocalDays(startOfLocalDay(startAt), 1)
    if (!day || !(nextMidnight > startAt)) {
      return
    }
    const end = Math.min(stopAt, nextMidnight)
    addWork(day, end - startAt)
    startAt = end
  }
}

/** Reuse the stored collection boundary on restarts. */
export function loadDailyAgentActivity(
  stored: StoredDailyAgentActivity | undefined,
  now: number
): StoredDailyAgentActivity {
  return (
    stored ?? {
      startedAt: now,
      startedDay: getLocalUsageDay(now) ?? '',
      historyEndsAt: startOfLocalDay(now),
      measured: {},
      estimate: null
    }
  )
}

/** Get the mutable measured bucket for a known calendar date. */
export function measuredActivityDay(
  activity: StoredDailyAgentActivity,
  day: string
): DailyAgentActivityTotals {
  return (activity.measured[day] ??= { day, agentsStarted: 0, workMs: 0 })
}
