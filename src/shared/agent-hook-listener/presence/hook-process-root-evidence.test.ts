import { describe, expect, it } from 'vitest'
import type { ProcessTableRow } from '../../process-observation/tables/process-table-snapshot'
import { classifyPaneHookProcess } from './hook-process-root-evidence'

const TTY = 'ttys001'
const FOREGROUND = 300

function row(pid: number, ppid: number, pgid: number, command: string, tty = TTY): ProcessTableRow {
  return { pid, ppid, pgid, tpgid: tty === TTY ? FOREGROUND : 0, tty, stat: 'S', command }
}

// A pane whose Claude Code updated itself in place: the original `claude` stays as a launcher and
// the new binary runs under it, in the same foreground job.
const PANE = [
  row(100, 1, 100, '(login)'),
  row(200, 100, 200, '-/bin/zsh -l'),
  row(300, 200, FOREGROUND, 'claude'),
  row(301, 300, FOREGROUND, '/Users/alice/.local/bin/claude'),
  row(
    302,
    301,
    FOREGROUND,
    '/Users/alice/.local/share/claude/ClaudeCode.app/Contents/MacOS/claude'
  ),
  row(303, 302, FOREGROUND, '/Users/alice/.local/share/claude/versions/2.1.316')
]

// Claude's Bash tool runs a shell in its own job, without the terminal, which starts `claude -p`.
const TOOL_RUN = [
  ...PANE.slice(0, 3),
  row(400, 300, 400, '/bin/zsh -c claude -p hi', '??'),
  row(401, 400, 400, 'claude -p hi', '??')
]

describe('classifyPaneHookProcess', () => {
  it('admits an in-place relaunch of the named owner as the pane root', () => {
    expect(
      classifyPaneHookProcess({
        rows: PANE,
        rootPid: 100,
        senderPid: 303,
        agent: 'claude',
        relaunchOf: 300
      })
    ).toBe('root')
  })

  it('keeps a same-agent chain ambiguous when no owner is named', () => {
    expect(
      classifyPaneHookProcess({ rows: PANE, rootPid: 100, senderPid: 303, agent: 'claude' })
    ).toBe('unknown')
  })

  it('keeps the relaunch ambiguous when the named owner is not its ancestor', () => {
    expect(
      classifyPaneHookProcess({
        rows: PANE,
        rootPid: 100,
        senderPid: 303,
        agent: 'claude',
        relaunchOf: 999
      })
    ).toBe('unknown')
  })

  it('keeps a relaunch outside the foreground job ambiguous', () => {
    const background = PANE.map((r) => (r.pid > 300 ? { ...r, pgid: 301 } : r))
    expect(
      classifyPaneHookProcess({
        rows: background,
        rootPid: 100,
        senderPid: 303,
        agent: 'claude',
        relaunchOf: 300
      })
    ).toBe('unknown')
  })

  it('still classifies a tool-run claude -p as nested when its owner is named', () => {
    expect(
      classifyPaneHookProcess({
        rows: TOOL_RUN,
        rootPid: 100,
        senderPid: 401,
        agent: 'claude',
        relaunchOf: 300
      })
    ).toBe('nested')
  })
})
