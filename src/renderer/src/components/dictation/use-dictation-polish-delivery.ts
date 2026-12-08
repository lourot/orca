import { useCallback, useMemo, useRef } from 'react'
import { useAppStore } from '@/store'
import type { VoiceSettings } from '../../../../shared/speech-types'
import { isAgentFacingTarget } from './dictation-agent-disclaimer'
import type { DictationInsertionTarget } from './dictation-insertion-target'
import type { DictationTranscriptDelivery } from './dictation-transcript-delivery'
import { copyUndeliveredDictation } from './dictation-undelivered-copy'
import { useDictationSendAfterPolish } from './use-dictation-send-after-polish'
import { useDictationTranscriptBuffer } from './use-dictation-transcript-buffer'

/**
 * Transcript cleanup for one dictation session: holds its finals, polishes them once it stops and
 * owns the explicit send that may follow. Without cleanup, finals marked for an agent are still held
 * so they land as one marked block; all others pass straight through.
 */
export function useDictationPolishDelivery(clearQueuedSend: () => void) {
  const isPolishing = useAppStore((s) => s.dictationState === 'polishing')
  const setDictationState = useAppStore((s) => s.setDictationState)
  const transcriptBuffer = useDictationTranscriptBuffer()
  const {
    phase: sendPhase,
    reset: resetSend,
    arm: armSend,
    disarm: disarmSend,
    deliver: deliverPolished
  } = useDictationSendAfterPolish(isPolishing)
  const targetRef = useRef<DictationInsertionTarget | null>(null)
  const guardedTerminalRef = useRef(false)

  /**
   * Starts a session and returns where its finals go: held until it stops, or delivered as they come.
   * The settings are read once, so toggling them mid-dictation cannot split a transcript.
   */
  const begin = useCallback(
    (
      voice: Pick<VoiceSettings, 'transcriptCleanupEnabled' | 'markDictatedTextForAgents'>,
      target: DictationInsertionTarget | null,
      deliver: DictationTranscriptDelivery
    ): ((text: string) => void) => {
      const cleanup = voice.transcriptCleanupEnabled === true
      const markForAgents = voice.markDictatedTextForAgents !== false
      guardedTerminalRef.current = cleanup && target?.kind === 'terminal'
      targetRef.current = target
      resetSend(cleanup ? target : null)
      transcriptBuffer.reset(
        cleanup
          ? 'polish'
          : markForAgents && target !== null && isAgentFacingTarget(target)
            ? 'hold'
            : 'off',
        markForAgents,
        (text, agentText) => {
          if (cleanup && target?.kind === 'terminal') {
            void deliverPolished(text, agentText, false)
          } else {
            deliver(text, target, agentText)
          }
        }
      )
      return (text) => {
        if (!transcriptBuffer.buffer(text)) {
          deliver(text, target)
        }
      }
    },
    [resetSend, transcriptBuffer, deliverPolished]
  )

  /** Lands what was buffered unpolished and passes later finals straight through (retry, failure, cancel). */
  const flushRaw = useCallback(() => {
    if (guardedTerminalRef.current) {
      clearQueuedSend()
    }
    disarmSend()
    transcriptBuffer.insertRaw(targetRef.current)
    transcriptBuffer.reset('off', false)
  }, [clearQueuedSend, disarmSend, transcriptBuffer])

  /**
   * Polishes and lands the buffered transcript; a session replaced meanwhile gets its words copied
   * instead. Resolves whether the session is still current.
   */
  const finish = useCallback(
    async (sessionId: string, isCurrent: () => boolean): Promise<boolean> => {
      // Enter before cleanup stops recording; only an explicit polish arm may submit.
      if (guardedTerminalRef.current) {
        clearQueuedSend()
      }
      await transcriptBuffer.finish(
        sessionId,
        targetRef.current,
        () => setDictationState('polishing'),
        async (text, agentText, polished) => {
          if (!isCurrent()) {
            copyUndeliveredDictation(agentText ?? text)
            return true
          }
          const sent = await deliverPolished(text, agentText, polished)
          return sent
        }
      )
      // A newer session owns the send state now; resetting it would drop that session's target.
      if (!isCurrent()) {
        return false
      }
      resetSend(null)
      return true
    },
    [transcriptBuffer, setDictationState, deliverPolished, clearQueuedSend, resetSend]
  )

  const indicator = useMemo(
    () => ({
      sendPhase,
      onArmSend: armSend,
      onUndoSend: disarmSend,
      onSkipPolish: transcriptBuffer.skip
    }),
    [sendPhase, armSend, disarmSend, transcriptBuffer]
  )

  return useMemo(
    () => ({
      begin,
      finish,
      flushRaw,
      abandon: () => resetSend(null),
      isPolishing: () => useAppStore.getState().dictationState === 'polishing',
      indicator
    }),
    [begin, finish, flushRaw, resetSend, indicator]
  )
}
