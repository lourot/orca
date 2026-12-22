import type { ActiveAgentNotesSendResult } from '../../messaging/terminal/active-agent-note-send-result'
import type { StructuredPromptDeliveryResult } from '../structured-agent-session-launch-callers'

/** Delivered releases notes once host/composer owns the text; failure is omitted when the chat already reports startup/cancellation. */
export type NewAgentPromptOutcome = { delivered: boolean; failure?: ActiveAgentNotesSendResult }

function notesFailure(
  result: Pick<StructuredPromptDeliveryResult, 'busy' | 'unconfirmed'>
): ActiveAgentNotesSendResult {
  return result.unconfirmed
    ? { status: 'unconfirmed', code: 'runtime-unverifiable' }
    : result.busy
      ? { status: 'not-ready', code: 'session-send-refused' }
      : { status: 'not-writable', code: 'session-send-refused' }
}

/** Settle prompts the caller keeps until delivery or recipient ownership is known. */
export function newAgentPromptOutcome(args: {
  delivery: Promise<
    Pick<StructuredPromptDeliveryResult, 'delivered'> & Partial<StructuredPromptDeliveryResult>
  >
}): Promise<NewAgentPromptOutcome> {
  return args.delivery.then(
    (result) =>
      result.inComposer || result.recipientOwned || (result.delivered && !result.unconfirmed)
        ? { delivered: true }
        : result.failureNotified
          ? { delivered: false }
          : { delivered: false, failure: notesFailure(result) },
    () => ({ delivered: false })
  )
}

export function agentLaunchPromptOwnership(
  delivery: Promise<StructuredPromptDeliveryResult> | undefined
): boolean | Promise<boolean> {
  return delivery ? newAgentPromptOutcome({ delivery }).then((outcome) => outcome.delivered) : true
}
