export type DictationSendControl = {
  shouldSubmit: () => boolean
  onSubmitting: () => void
}

export type DictationTerminalSendTarget = {
  contains: (element: EventTarget | null) => boolean
  isCurrent: () => boolean
  watchUserInput: (listener: () => void) => () => void
  deliver: (
    text: string,
    agentText: string | undefined,
    control: DictationSendControl
  ) => Promise<'sent' | 'pasted' | 'undelivered' | 'unconfirmed'>
}

type CaptureTarget = (paneId: number) => Promise<DictationTerminalSendTarget | null>
const targets = new Map<string, CaptureTarget>()

/** Registers the pane owner so capture pins its transport before polishing can outlive focus. */
export function registerDictationTerminalSendTarget(
  tabId: string,
  capture: CaptureTarget
): () => void {
  targets.set(tabId, capture)
  return () => {
    if (targets.get(tabId) === capture) {
      targets.delete(tabId)
    }
  }
}

/** Captures the original pane, never the active pane at delivery time. */
export async function captureDictationTerminalSendTarget(
  tabId: string,
  paneId: number
): Promise<DictationTerminalSendTarget | null> {
  return (await targets.get(tabId)?.(paneId)) ?? null
}
