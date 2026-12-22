import { findOptionOccurrence } from '../../shared/cli/command-option-occurrence'
import { getCommandTokenPathBasename } from '../../shared/shell/command-resolution/command-token-scanner'
import {
  tokenizeStartupCommand,
  type AgentStartupShell
} from '../../shared/agent-launch/startup/tui-agent-startup-shell'

const OPENCODE_EXECUTABLE = /^opencode2?$/
const UNQUOTED_CONTROL = /[;&|<>()$`\n\r]/
const DOUBLE_QUOTED_EXPANSION = /[$`]/

/** Any shell syntax that could run a second command or expand outside the visible tokens. */
function hasShellControl(command: string): boolean {
  let quote: "'" | '"' | null = null
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i]
    if (quote === "'") {
      quote = ch === "'" ? null : quote
    } else if (quote === '"') {
      if (ch === '\\') {
        i += 1
      } else if (ch === '"') {
        quote = null
      } else if (DOUBLE_QUOTED_EXPANSION.test(ch)) {
        return true
      }
    } else if (ch === "'" || ch === '"') {
      quote = ch
    } else if (ch === '\\') {
      i += 1
    } else if (UNQUOTED_CONTROL.test(ch)) {
      return true
    }
  }
  return quote !== null
}

/**
 * True only for one plain `opencode --standalone ...` command: a chained second `opencode` would
 * attach to the shared background service and hand it this launch's credential.
 */
export function isPrivateOpenCodeLaunch(
  command: string | undefined,
  shell: AgentStartupShell
): boolean {
  if (!command || shell !== 'posix' || hasShellControl(command)) {
    return false
  }
  const parsed = tokenizeStartupCommand(command, shell)
  if (!parsed.ok || parsed.spans.some((span) => span.divergesFromShell)) {
    return false
  }
  return (
    OPENCODE_EXECUTABLE.test(getCommandTokenPathBasename(parsed.tokens[0] ?? '')) &&
    findOptionOccurrence(parsed.tokens, ['--standalone'], true, [], 1, false) !== null
  )
}
