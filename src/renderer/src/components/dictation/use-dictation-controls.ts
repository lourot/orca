import { useEffect, type RefObject } from 'react'
import type { DictationMode, DictationState } from '../../../../shared/speech-types'
import { DICTATION_CONTROL_EVENT } from './dictation-control-events'

/** Shares the stop/start lifecycle between the dictation shortcut and on-screen controls. */
export function useDictationControls({
  enabled,
  mode,
  state,
  start,
  stop
}: {
  enabled: boolean
  mode: DictationMode
  state: RefObject<DictationState>
  start: () => Promise<void>
  stop: () => Promise<void>
}): void {
  useEffect(() => {
    if (mode !== 'toggle') {
      return
    }
    const handleKeyDown = (): void => {
      if (!enabled || state.current === 'stopping') {
        return
      }
      if (state.current === 'listening' || state.current === 'starting') {
        void stop()
      } else {
        void start()
      }
    }
    // Main intercepts the chord before xterm or system shortcuts receive it.
    return window.api.ui.onDictationKeyDown(handleKeyDown)
  }, [enabled, mode, state, start, stop])

  useEffect(() => {
    const handleControl = (event: Event): void => {
      if (!enabled || state.current === 'stopping' || !(event instanceof CustomEvent)) {
        return
      }
      const action: unknown = event.detail
      if (action === 'start') {
        if (state.current === 'idle') {
          void start()
        }
        return
      }
      if (action === 'stop') {
        if (state.current === 'listening' || state.current === 'starting') {
          void stop()
        }
        return
      }
      if (action !== 'toggle') {
        return
      }
      if (state.current === 'listening' || state.current === 'starting') {
        void stop()
      } else {
        void start()
      }
    }
    document.addEventListener(DICTATION_CONTROL_EVENT, handleControl)
    return () => document.removeEventListener(DICTATION_CONTROL_EVENT, handleControl)
  }, [enabled, state, start, stop])
}
