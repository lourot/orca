import { useMemo, useRef } from 'react'
import type { DictationInsertionTarget } from './dictation-insertion-target'
import { appendDictationText } from '../../../../shared/dictation-transcript-spacing'
import { polishDictationTranscript } from './dictation-transcript-polish'
import { wrapDictationForAgent } from './dictation-agent-disclaimer'

/** Lands text in the session's target; `agentText` is the same words wrapped for an agent. */
export type DictationBufferInsert = (text: string, agentText: string | undefined) => void

/** `hold` lands the whole transcript once at stop, so an agent gets one marked block; `polish` also cleans it up. */
export type DictationBufferMode = 'off' | 'hold' | 'polish'

export type DictationTranscriptBuffer = {
  /** Starts a session; settings are read once so toggling them mid-dictation cannot split a transcript. */
  reset: (mode: DictationBufferMode, markForAgents: boolean, insert?: DictationBufferInsert) => void
  /** Buffers a final segment unless the mode is `off`; false means the caller inserts it now. */
  buffer: (text: string) => boolean
  /** Inserts the buffered transcript once into the target, polished first in `polish` mode. */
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

/** Holds the final segments of a dictation until it ends, unless its mode is `off`. */
export function useDictationTranscriptBuffer(): DictationTranscriptBuffer {
  const modeRef = useRef<DictationBufferMode>('off')
  const markForAgentsRef = useRef(false)
  const insertRef = useRef<DictationBufferInsert | null>(null)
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
      insertRef.current?.(text, agentText ?? undefined)
    }
    return {
      reset: (mode, markForAgents, insert) => {
        modeRef.current = mode
        markForAgentsRef.current = markForAgents
        insertRef.current = insert ?? null
        pendingRef.current = ''
      },
      buffer: (text) => {
        if (modeRef.current === 'off') {
          return false
        }
        pendingRef.current = appendDictationText(pendingRef.current, text)
        return true
      },
      finish: async (sessionId, target, onPolishing, deliverPolished) => {
        const transcript = take()
        if (!transcript || !target) {
          return
        }
        if (modeRef.current === 'hold') {
          deliver(transcript, target, false)
          return
        }
        onPolishing()
        const skip = new AbortController()
        const markForAgents = markForAgentsRef.current
        const insert = insertRef.current
        skipRef.current = skip
        try {
          const result = await polishDictationTranscript(sessionId, transcript, skip.signal)
          const agentText = markForAgents
            ? (wrapDictationForAgent(result.text, target, result.polished) ?? undefined)
            : undefined
          if (!(await deliverPolished?.(result.text, agentText, result.polished))) {
            insert?.(result.text, agentText)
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
