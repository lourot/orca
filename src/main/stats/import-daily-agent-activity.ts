import { consumeCompleteJsonlLines } from '../ai-vault/parsing/session-scanner-jsonl-reader'
import { asRecord } from '../ai-vault/parsing/session-record-fields'
import { listClaudeTranscriptFiles } from '../claude-usage/transcript-file-discovery'
import { listCodexSessionFiles } from '../codex-usage/codex-session-file-discovery'
import { isDefinitiveAbsence } from '../../shared/errors/definitive-filesystem-absence'
import type {
  DailyAgentActivitySnapshot,
  EstimatedDailyAgentActivity
} from '../../shared/diagnostics/process-stats-types'
import { getLocalUsageDay } from '../usage/reporting/range-query/usage-calendar-range'
import { createUsageWorktreeResolver } from '../usage/worktree-attribution/usage-worktree-resolver'
import type { UsageScanWorktreeRef } from '../usage/provider-lifecycle/usage-provider-contract'
import { splitDailyAgentWork } from './daily-agent-activity'
import {
  readClaudeHistoricalTurns,
  readCodexHistoricalTurns,
  type HistoricalAgentTurn
} from './historical-agent-turns'

export type DailyActivityImportRequest = {
  from: number
  before: number
  worktrees: UsageScanWorktreeRef[]
  claudeProfileDirs: string[]
}

type DailyActivityEstimate = NonNullable<DailyAgentActivitySnapshot['estimate']>

/** Summarize the attributed, unique turns inside the historical collection window. */
export function aggregateHistoricalTurns(
  turns: Iterable<HistoricalAgentTurn>,
  { from, before }: Pick<DailyActivityImportRequest, 'from' | 'before'>
): EstimatedDailyAgentActivity[] {
  const days = new Map<string, EstimatedDailyAgentActivity>()
  const dayFor = (day: string): EstimatedDailyAgentActivity => {
    const existing = days.get(day)
    if (existing) {
      return existing
    }
    const created = { day, agentsStarted: null, workMs: null }
    days.set(day, created)
    return created
  }
  for (const { startAt, stopAt } of turns) {
    if (startAt >= before || (startAt < from && (stopAt ?? startAt) <= from)) {
      continue
    }
    if (startAt >= from) {
      const day = getLocalUsageDay(startAt)
      if (day) {
        const bucket = dayFor(day)
        bucket.agentsStarted = (bucket.agentsStarted ?? 0) + 1
      }
    }
    if (stopAt !== undefined) {
      splitDailyAgentWork(Math.max(from, startAt), Math.min(before, stopAt), (day, ms) => {
        const bucket = dayFor(day)
        bucket.workMs = (bucket.workMs ?? 0) + ms
      })
      if (stopAt === startAt && startAt >= from) {
        const day = getLocalUsageDay(startAt)
        if (day) {
          dayFor(day).workMs ??= 0
        }
      }
    }
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day))
}

/** Run only on the usage worker. The return value contains no transcript records. */
export async function importDailyAgentActivity(
  request: DailyActivityImportRequest,
  onFilesScanned: (count: number) => void
): Promise<DailyActivityEstimate> {
  if (!request.worktrees.length) {
    return { days: [], incomplete: false }
  }
  const [claudeFiles, codexFiles, resolveWorktree] = await Promise.all([
    listClaudeTranscriptFiles(request.claudeProfileDirs),
    listCodexSessionFiles(),
    createUsageWorktreeResolver(request.worktrees)
  ])
  const turns = new Map<string, HistoricalAgentTurn>()
  let incomplete = false

  for (const [provider, files] of [
    ['claude', claudeFiles],
    ['codex', codexFiles]
  ] as const) {
    const accept = (turn: HistoricalAgentTurn): void => {
      if (
        !turn.cwd ||
        !resolveWorktree(turn.cwd) ||
        turn.startAt >= request.before ||
        (turn.startAt < request.from && (turn.stopAt ?? turn.startAt) <= request.from)
      ) {
        return
      }
      const key = `${provider}:${turn.id}`
      const existing = turns.get(key)
      if (!existing || (existing.stopAt === undefined && turn.stopAt !== undefined)) {
        turns.set(key, turn)
      }
    }
    for (const path of files) {
      if (provider === 'claude' && path.split(/[/\\]/).includes('subagents')) {
        continue
      }
      const codexReader = provider === 'codex' ? readCodexHistoricalTurns() : null
      const read = codexReader?.read ?? readClaudeHistoricalTurns(accept)
      try {
        const result = await consumeCompleteJsonlLines({
          path,
          start: 0,
          onLine: (line) => {
            if (!line.trim()) {
              return
            }
            try {
              const row = asRecord(JSON.parse(line))
              if (row) {
                read(row)
              }
            } catch (error) {
              if (!(error instanceof SyntaxError)) {
                throw error
              }
              incomplete = true
            }
          }
        })
        codexReader?.finish(accept)
        incomplete ||= result.skippedRecords.length > 0 || result.trailingPartialLine !== null
      } catch (error) {
        if (!isDefinitiveAbsence(error)) {
          throw error
        }
        incomplete = true
      }
      onFilesScanned(1)
    }
  }
  return { days: aggregateHistoricalTurns(turns.values(), request), incomplete }
}
