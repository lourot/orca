import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { listClaudeTranscriptFiles } from '../claude-usage/transcript-file-discovery'
import { listCodexSessionFiles } from '../codex-usage/codex-session-file-discovery'
import { importDailyAgentActivity } from './import-daily-agent-activity'

vi.mock('../claude-usage/transcript-file-discovery', () => ({ listClaudeTranscriptFiles: vi.fn() }))
vi.mock('../codex-usage/codex-session-file-discovery', () => ({ listCodexSessionFiles: vi.fn() }))

describe('historical daily agent activity', () => {
  it('imports timed turns once, clips the history at midnight, and leaves unknown work time null', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orca-daily-import-'))
    try {
      const cwd = join(dir, 'workspace')
      const from = +new Date(2026, 8, 7)
      const before = +new Date(2026, 8, 11)
      const localTime = (day: number, hour: number, minute = 0) =>
        new Date(2026, 8, day, hour, minute).toISOString()
      const jsonl = (file: string, ...rows: unknown[]) => {
        const path = join(dir, file)
        writeFileSync(path, `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`)
        return path
      }
      const claudeStop = {
        type: 'system',
        subtype: 'turn_duration',
        uuid: 'claude-turn',
        timestamp: localTime(9, 0, 10),
        durationMs: 20 * 60_000
      }
      vi.mocked(listClaudeTranscriptFiles).mockResolvedValue([
        jsonl('claude.jsonl', { cwd }, claudeStop),
        jsonl('claude-fork.jsonl', { cwd }, claudeStop),
        jsonl('unrelated.jsonl', { cwd: `${cwd}-other` }, { ...claudeStop, uuid: 'unrelated' })
      ])
      const codexMeta = { type: 'session_meta', payload: { cwd } }
      const codexEvent = (type: string, id: string, timestamp: string) => ({
        type: 'event_msg',
        timestamp,
        payload: { type, turn_id: id }
      })
      const codexStart = codexEvent('task_started', 'crossing', localTime(10, 23, 30))
      vi.mocked(listCodexSessionFiles).mockResolvedValue([
        jsonl('codex-copy.jsonl', codexMeta, codexStart),
        jsonl(
          'codex.jsonl',
          codexMeta,
          codexStart,
          codexEvent('task_complete', 'crossing', localTime(11, 2)),
          codexEvent('task_started', 'untimed', localTime(9, 10)),
          codexEvent('task_started', 'other-branch', localTime(10, 10)),
          { type: 'turn_context', payload: { turn_id: 'other-branch', cwd: `${cwd}-outside` } },
          codexEvent('task_started', 'new', localTime(11, 10))
        ),
        jsonl(
          'codex-no-duration.jsonl',
          codexMeta,
          codexEvent('task_started', 'no-duration', localTime(7, 10))
        )
      ])

      const progress = vi.fn()
      const estimate = await importDailyAgentActivity(
        {
          from,
          before,
          claudeProfileDirs: [],
          worktrees: [
            { path: cwd, displayName: 'Workspace', repoId: 'repo', worktreeId: 'workspace' }
          ]
        },
        progress
      )

      expect(estimate).toEqual({
        incomplete: false,
        days: [
          { day: '2026-09-07', agentsStarted: 1, workMs: null },
          { day: '2026-09-08', agentsStarted: 1, workMs: 600_000 },
          { day: '2026-09-09', agentsStarted: 1, workMs: 600_000 },
          { day: '2026-09-10', agentsStarted: 1, workMs: 1_800_000 }
        ]
      })
      expect(progress).toHaveBeenCalledTimes(6)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
