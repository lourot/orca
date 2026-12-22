import { isAbsolute } from 'node:path'
import { record } from '../../../../shared/agent-hook-listener/providers/codex/codex-rollout-jsonl-format'
import {
  findAgentExecutableIndex,
  isAgentExecutableToken,
  unwrapAgentCommandSlice
} from '../../../../shared/agent-launch/startup/agent-executable-args'
import { SETUP_AGENT_SEQUENCE_STARTUP_COMMAND_ENV as STARTUP } from '../../../../shared/agent-launch/startup/setup-agent-sequencing'
import {
  quoteStartupArg,
  tokenizeStartupCommand,
  type AgentStartupShell
} from '../../../../shared/agent-launch/startup/tui-agent-startup-shell'
import { forEachCodexSessionLedgerRecord } from '../../../codex/history/rollouts/codex-session-ledger-stream'

const SETTINGS_EVENT = Buffer.from('"thread_settings_applied"')

/** Codex 0.179 rejects even saved roots on unloaded threads (openai/codex#69148). */
export async function removeSavedCodexDirectories(
  command: string | undefined,
  env: Record<string, string> | undefined,
  verifiedTranscriptPath: string,
  id: string,
  shell: AgentStartupShell
) {
  const sequenced = env?.[STARTUP]
  if (
    !verifiedTranscriptPath.endsWith('.jsonl') ||
    (!command?.includes('--add-dir') && !sequenced?.includes('--add-dir'))
  ) {
    return { command, env }
  }
  const roots = new Set<string>()
  let pendingSettings = false
  try {
    await forEachCodexSessionLedgerRecord(
      verifiedTranscriptPath,
      (item) => {
        pendingSettings = false
        const payload = record(item.payload)
        if (
          item.type !== 'event_msg' ||
          payload?.type !== 'thread_settings_applied' ||
          payload.thread_id !== id
        ) {
          return
        }
        roots.clear()
        const paths = record(payload.thread_settings)?.runtime_workspace_roots
        if (
          Array.isArray(paths) &&
          paths.every((path): path is string => typeof path === 'string')
        ) {
          for (const path of paths) {
            if (isAbsolute(path)) {
              roots.add(path)
            }
          }
        }
      },
      {
        throwOnReadFailure: true,
        shouldParseBuffer: (buffer, start, end) => {
          if (!buffer.subarray(start, end).includes(SETTINGS_EVENT)) {
            return false
          }
          // A truncated settings line never reaches the record callback.
          pendingSettings = true
          return true
        }
      }
    )
  } catch {
    // Missing evidence must never silently discard a requested directory.
    return { command, env }
  }
  if (pendingSettings || !roots.size) {
    return { command, env }
  }
  const updated = sequenced && omitSavedRoots(sequenced, roots, id, shell)
  return {
    command: command && omitSavedRoots(command, roots, id, shell),
    env: updated && updated !== sequenced ? { ...env, [STARTUP]: updated } : env
  }
}

/** Cut only literal argument spans, preserving shell quoting and setup prefixes. */
function omitSavedRoots(
  command: string,
  roots: Set<string>,
  id: string,
  shell: AgentStartupShell
): string {
  const { start, end } = unwrapAgentCommandSlice(command, shell)
  const parsed = tokenizeStartupCommand(command.slice(start, end), shell)
  if (!parsed.ok) {
    return command
  }
  const { tokens, spans } = parsed
  const executable = findAgentExecutableIndex(tokens, shell, (token) =>
    isAgentExecutableToken(token, ['codex'])
  )
  if (
    executable < 0 ||
    tokens.at(-2) !== 'resume' ||
    tokens.at(-1) !== id ||
    tokens.slice(executable + 1).includes('--') ||
    spans.slice(executable).some((span) => span.divergesFromShell)
  ) {
    return command
  }
  let result = command
  for (let i = tokens.length - 3; i > executable; i--) {
    const split = tokens[i - 1] === '--add-dir'
    if (!split && !tokens[i].startsWith('--add-dir=')) {
      continue
    }
    const path = split ? tokens[i] : tokens[i].slice('--add-dir='.length)
    const raw = command.slice(start + spans[i].start, start + spans[i].end)
    const plain = raw === tokens[i] && /^[a-zA-Z0-9_./:=@-]+$/.test(raw)
    if (!roots.has(path) || (!plain && raw !== quoteStartupArg(tokens[i], shell))) {
      continue
    }
    const first = split ? i - 1 : i
    result = result.slice(0, start + spans[first - 1].end) + result.slice(start + spans[i].end)
    i = first
  }
  return result
}
