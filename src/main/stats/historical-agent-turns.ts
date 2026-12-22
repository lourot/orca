import { asRecord } from '../ai-vault/parsing/session-record-fields'

export type HistoricalAgentTurn = {
  id: string
  cwd: string | null
  startAt: number
  stopAt?: number
}

/** Read provider record times without inferring a turn from message content. */
function timestamp(value: unknown): number | undefined {
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value * 1_000
    : undefined
}

/** Project the completed main turns in a Claude transcript. */
export function readClaudeHistoricalTurns(accept: (turn: HistoricalAgentTurn) => void) {
  let cwd: string | null = null
  return (row: Record<string, unknown>): void => {
    if (row.isSidechain === true) {
      return
    }
    if (typeof row.cwd === 'string') {
      cwd = row.cwd
    }
    if (row.type !== 'system' || row.subtype !== 'turn_duration' || typeof row.uuid !== 'string') {
      return
    }
    const stopAt = timestamp(row.timestamp)
    const ms = row.durationMs
    if (stopAt !== undefined && typeof ms === 'number' && Number.isFinite(ms) && ms >= 0) {
      accept({ id: row.uuid, cwd, startAt: stopAt - ms, stopAt })
    }
  }
}

type CodexTurnEdges = {
  cwd?: string
  startedAt?: number
  completedAt?: number
  durationMs?: number
}

/** Read Codex lifecycle edges and assign each turn its own working directory when available. */
export function readCodexHistoricalTurns() {
  let sessionCwd: string | null = null
  let subagent = false
  const turns = new Map<string, CodexTurnEdges>()
  return {
    read(row: Record<string, unknown>): void {
      const payload = asRecord(row.payload)
      if (!payload) {
        return
      }
      if (row.type === 'session_meta') {
        sessionCwd = typeof payload.cwd === 'string' ? payload.cwd : sessionCwd
        subagent ||= payload.source === 'subagent' || Boolean(asRecord(payload.source)?.subagent)
        return
      }
      if (subagent || typeof payload.turn_id !== 'string') {
        return
      }
      const id = payload.turn_id
      const edge = turns.get(id) ?? {}
      if (row.type === 'turn_context' && typeof payload.cwd === 'string') {
        edge.cwd = payload.cwd
      } else if (row.type === 'event_msg') {
        if (payload.type === 'task_started' || payload.type === 'turn_started') {
          edge.startedAt ??= timestamp(payload.started_at) ?? timestamp(row.timestamp)
        } else if (payload.type === 'task_complete' || payload.type === 'turn_complete') {
          edge.startedAt ??= timestamp(payload.started_at)
          edge.completedAt ??= timestamp(payload.completed_at) ?? timestamp(row.timestamp)
          const duration = payload.duration_ms
          if (typeof duration === 'number' && Number.isFinite(duration) && duration >= 0) {
            edge.durationMs ??= duration
          }
        } else {
          return
        }
      } else {
        return
      }
      turns.set(id, edge)
    },
    finish(accept: (turn: HistoricalAgentTurn) => void): void {
      if (subagent) {
        return
      }
      for (const [id, edge] of turns) {
        const startAt =
          edge.startedAt ??
          (edge.completedAt !== undefined && edge.durationMs !== undefined
            ? edge.completedAt - edge.durationMs
            : undefined)
        if (startAt === undefined) {
          continue
        }
        const stopAt = edge.durationMs === undefined ? edge.completedAt : startAt + edge.durationMs
        accept({
          id,
          cwd: edge.cwd ?? sessionCwd,
          startAt,
          ...(stopAt !== undefined && stopAt >= startAt ? { stopAt } : {})
        })
      }
    }
  }
}
