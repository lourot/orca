import { sliceAtCodeUnitLimit } from './text/surrogate-safe-text-slice'

export type RollingAgentTitleTurn = { prompt: string; assistantMessage?: string }

/** Request/result contract for regenerating an agent tab's rolling title from
 *  its conversation. Shared so main, preload and the web shim agree. */
export type RollingAgentTitleArgs = {
  worktreePath: string
  connectionId?: string
  /** The session's opening request or its own name, when known. */
  openingRequest?: string
  /** Recent turns, oldest first; the last is the turn that just finished. */
  turns: RollingAgentTitleTurn[]
}

export type RollingAgentTitleResult =
  | { success: true; title: string }
  | { success: false; error: string }

export const ROLLING_TITLE_MAX_TURNS = 4
const MAX_OPENING_CHARS = 600
const MAX_PROMPT_CHARS = 400
const MAX_REPLY_CHARS = 600

/** One line, clipped: keeps the model input bounded however long a turn was. */
function clipTurnText(text: unknown, limit: number): string {
  if (typeof text !== 'string') {
    return ''
  }
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > limit ? `${sliceAtCodeUnitLimit(line, limit - 1).trimEnd()}…` : line
}

/** A bounded turn, or null when it has no prompt to summarize. */
export function rollingTitleTurn(
  prompt: unknown,
  assistantMessage?: unknown
): RollingAgentTitleTurn | null {
  const clippedPrompt = clipTurnText(prompt, MAX_PROMPT_CHARS)
  if (!clippedPrompt) {
    return null
  }
  const reply = clipTurnText(assistantMessage, MAX_REPLY_CHARS)
  return reply ? { prompt: clippedPrompt, assistantMessage: reply } : { prompt: clippedPrompt }
}

/**
 * The newest turns, oldest first. `earlierPrompts` (oldest first) fills the window
 * with prompt-only turns the renderer did not record itself, e.g. after a reload.
 */
export function rollingTitleTurnWindow(
  recorded: readonly RollingAgentTitleTurn[],
  earlierPrompts: readonly string[]
): RollingAgentTitleTurn[] {
  const recordedPrompts = new Set(recorded.map((turn) => turn.prompt))
  const earlier: RollingAgentTitleTurn[] = []
  for (const prompt of earlierPrompts) {
    const turn = rollingTitleTurn(prompt)
    if (turn && !recordedPrompts.has(turn.prompt) && earlier.at(-1)?.prompt !== turn.prompt) {
      earlier.push(turn)
    }
  }
  return [...earlier, ...recorded].slice(-ROLLING_TITLE_MAX_TURNS)
}

/** The bounded model input for a title request, or null when there is nothing to summarize. */
export function rollingTitleConversation(
  args: Pick<RollingAgentTitleArgs, 'openingRequest' | 'turns'>
): { firstPrompt: string; recentTurns: string } | null {
  const turns = (Array.isArray(args.turns) ? args.turns : [])
    .map((turn) => rollingTitleTurn(turn?.prompt, turn?.assistantMessage))
    .filter((turn): turn is RollingAgentTitleTurn => turn !== null)
    .slice(-ROLLING_TITLE_MAX_TURNS)
  if (turns.length === 0) {
    return null
  }
  return {
    firstPrompt: clipTurnText(args.openingRequest, MAX_OPENING_CHARS) || turns[0].prompt,
    recentTurns: turns
      .map((turn) =>
        turn.assistantMessage
          ? `User: ${turn.prompt}\nAssistant: ${turn.assistantMessage}`
          : `User: ${turn.prompt}`
      )
      .join('\n\n')
  }
}

const MAX_TITLE_WORDS = 9
// Openers of a reply about the request (a refusal, a question back, a description of the task) rather than a title.
const SENTENCE_LEADS = [
  String.raw`i(?:'m|'d|'ll|'ve)?\s`,
  String.raw`(?:there|here|that|it)(?:'s|\ss)\s`,
  String.raw`(?:there|here|this|that|it)\s+(?:is|are|was|were|seems?|appears?|looks?)\b`,
  String.raw`this\s+(?:conversation|chat|request|task|session|message|prompt)\b`,
  String.raw`the\s+(?:\S+\s+)?(?:task|request|conversation|chat|user|prompt|message|assistant|session)\b`,
  String.raw`(?:sorry|unfortunately|unable|cannot|can't|please|let me|based on|as an?|you|could you|can you|would you|not enough|no (?:clear|specific|title))\b`,
  String.raw`(?:sure|certainly|okay|ok)[,.!]`
]
const SENTENCE_LEAD = new RegExp(`^(?:${SENTENCE_LEADS.join('|')})`, 'i')
const TRAILING_SENTENCE_PUNCTUATION = /[.,;:…]$/

/** False for output that reads as a sentence about the request rather than a title, so the caller keeps the previous one. */
export function isRollingTitleCandidate(title: string): boolean {
  const text = title.replace(/[‘’]/g, "'").trim()
  return (
    text.length > 0 &&
    text.split(/\s+/).length <= MAX_TITLE_WORDS &&
    !TRAILING_SENTENCE_PUNCTUATION.test(text) &&
    !SENTENCE_LEAD.test(text)
  )
}
