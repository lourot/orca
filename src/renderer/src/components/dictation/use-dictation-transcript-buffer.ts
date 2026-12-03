import { useMemo, useRef } from 'react'
import { insertText, type DictationInsertionTarget } from './dictation-insertion-target'
import { formatFinalTranscriptSegment } from '../../../../shared/dictation-transcript-spacing'
import { polishDictationTranscript } from './dictation-transcript-polish'
import { wrapDictationForAgent } from './dictation-agent-disclaimer'

export type DictationTranscriptBuffer = {
  /** Starts a session; settings are read once so toggling them mid-dictation cannot split a transcript. */
  reset: (cleanupEnabled: boolean, markForAgents: boolean) => void
  /** Buffers a final segment when cleanup is on; false means the caller inserts it now. */
  buffer: (text: string) => boolean
  /** Polishes the buffered transcript and inserts it once into the target. */
  finish: (
    sessionId: string,
    target: DictationInsertionTarget | null,
    onPolishing: () => void,
    deliverPolished?: (
      text: string,
      agentText: string | undefined,
      polished: boolean
    ) => Promise<boolean>
  ) => Promise<void>
  /** Inserts the buffered transcript unpolished, e.g. when speech fails mid-dictation. */
  insertRaw: (target: DictationInsertionTarget | null) => void
  /** Cancels a running cleanup; the raw transcript is inserted instead. */
  skip: () => void
}

/** Holds the final segments of a dictation until it ends, when transcript cleanup is enabled. */
export function useDictationTranscriptBuffer(): DictationTranscriptBuffer {
  const enabledRef = useRef(false)
  const markForAgentsRef = useRef(false)
  const pendingRef = useRef('')
  const skipRef = useRef<AbortController | null>(null)
  return useMemo(() => {
    const take = (): string => {
      const transcript = pendingRef.current
      pendingRef.current = ''
      return transcript
    }
    const deliver = (text: string, target: DictationInsertionTarget, polished: boolean): void => {
      const agentText = markForAgentsRef.current
        ? wrapDictationForAgent(text, target, polished)
        : null
      insertText(text, target, agentText ?? undefined)
    }
    return {
      reset: (cleanupEnabled, markForAgents) => {
        enabledRef.current = cleanupEnabled
        markForAgentsRef.current = markForAgents
        pendingRef.current = ''
      },
      buffer: (text) => {
        if (!enabledRef.current) {
          return false
        }
        pendingRef.current += formatFinalTranscriptSegment(text, pendingRef.current)
        return true
      },
      finish: async (sessionId, target, onPolishing, deliverPolished) => {
        const transcript = take()
        if (!transcript || !target) {
          return
        }
        onPolishing()
        const skip = new AbortController()
        const markForAgents = markForAgentsRef.current
        skipRef.current = skip
        try {
          const result = await polishDictationTranscript(sessionId, transcript, skip.signal)
          const agentText = markForAgents
            ? (wrapDictationForAgent(result.text, target, result.polished) ?? undefined)
            : undefined
          if (!(await deliverPolished?.(result.text, agentText, result.polished))) {
            insertText(result.text, target, agentText)
          }
        } finally {
          if (skipRef.current === skip) {
            skipRef.current = null
          }
        }
      },
      insertRaw: (target) => {
        const transcript = take()
        if (transcript && target) {
          deliver(transcript, target, false)
        }
      },
      skip: () => skipRef.current?.abort()
    }
  }, [])
}
