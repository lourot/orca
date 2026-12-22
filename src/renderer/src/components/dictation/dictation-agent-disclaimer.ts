import type { DictationInsertionTarget } from './dictation-insertion-target'

/** Marks an editable element whose text goes to an agent, e.g. the native chat prompt. */
export const DICTATION_AGENT_INPUT_ATTRIBUTE = 'data-dictation-agent-input'

const SPELLING_HINT =
  'names, identifiers and technical terms may be misspelled. Interpret by sound and check spellings against the repository.'

/** Whether dictated text bound for `target` reaches an agent: a terminal, chat prompt or composer. */
export function isAgentFacingTarget(target: DictationInsertionTarget): boolean {
  if (target.kind === 'terminal' || target.kind === 'composer') {
    return true
  }
  return (
    target.kind === 'contentEditable' &&
    target.element.closest(`[${DICTATION_AGENT_INPUT_ATTRIBUTE}]`) !== null
  )
}

/**
 * Wraps dictation bound for an agent (terminal, chat prompt or composer) in a note that it came
 * from speech: the speech pipeline never sees the repository, so names and identifiers come out
 * misspelled. Null for other fields (commit message, search, rename), which get plain text.
 */
export function wrapDictationForAgent(
  text: string,
  target: DictationInsertionTarget,
  cleaned: boolean
): string | null {
  if (!isAgentFacingTarget(target)) {
    return null
  }
  const origin = cleaned
    ? 'Transcribed from speech, then cleaned up by an AI that cannot see the repository'
    : 'Transcribed from speech by an AI that cannot see the repository'
  return `<dictated-text note="${origin}; ${SPELLING_HINT}">\n${text}\n</dictated-text>`
}

/** Wraps text for `target` once it lands; cleaned text is noted as such. */
export type DictationAgentMarker = (text: string, cleaned: boolean) => string | undefined

/**
 * The marker for a session bound for an agent with "Mark dictated text for agents" on, else
 * undefined. A marked session holds its words and lands them once, so the agent gets one block.
 */
export function dictationAgentMarker(
  voice: { markDictatedTextForAgents?: boolean } | undefined,
  target: DictationInsertionTarget | null
): DictationAgentMarker | undefined {
  if (voice?.markDictatedTextForAgents === false || !target || !isAgentFacingTarget(target)) {
    return undefined
  }
  return (text, cleaned) => wrapDictationForAgent(text, target, cleaned) ?? undefined
}

/**
 * Picks what a terminal pane receives. Without bracketed paste each line break is an Enter, so
 * dictated lines would run before the user reviews them: such panes get the plain text on one line.
 */
export function terminalDictationText(
  text: string,
  agentText: string | undefined,
  bracketedPasteMode: boolean
): string {
  if (bracketedPasteMode) {
    return agentText ?? text
  }
  return text.replace(/[^\S\n]*\r?\n\s*/g, ' ')
}

/** Textbox attributes for an agent prompt editor: the role plus the dictation marker. */
export const AGENT_PROMPT_TEXTBOX_ATTRIBUTES = {
  role: 'textbox',
  [DICTATION_AGENT_INPUT_ATTRIBUTE]: 'true'
} as const
