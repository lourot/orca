import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/app-keyboard-router'
import { translate } from '@/i18n/i18n'
import {
  captureDictationTerminalSendTarget,
  type DictationTerminalSendTarget
} from './dictation-terminal-send-target'
import {
  copyUndeliveredDictation,
  type DictationInsertionTarget
} from './dictation-insertion-target'

export type DictationSendPhase =
  | 'unavailable'
  | 'ready'
  | 'armed'
  | 'pasting'
  | 'pasting-only'
  | 'sending'
type SendRun = {
  active: boolean
  armed: boolean
  delivering: boolean
  submitting: boolean
  target: DictationTerminalSendTarget | null
  stopWatching?: () => void
}

/** Owns one explicit send request; focus changes never retarget or cancel it. */
export function useDictationSendAfterPolish(isPolishing: boolean) {
  const [phase, setPhase] = useState<DictationSendPhase>('unavailable')
  const runRef = useRef<SendRun | null>(null)
  const polishingRef = useRef(isPolishing)
  polishingRef.current = isPolishing

  const reset = useCallback((target: DictationInsertionTarget | null) => {
    if (runRef.current) {
      runRef.current.active = false
    }
    runRef.current?.stopWatching?.()
    const run: SendRun = {
      active: true,
      armed: false,
      delivering: false,
      submitting: false,
      target: null
    }
    runRef.current = run
    setPhase('unavailable')
    if (target?.kind !== 'terminal') {
      return
    }
    void captureDictationTerminalSendTarget(target.tabId, target.paneId)
      .then((captured) => {
        if (!run.active || !captured?.isCurrent()) {
          return
        }
        run.target = captured
        run.stopWatching = captured.watchUserInput(() => {
          if (!run.active || !run.armed || run.submitting) {
            return
          }
          run.armed = false
          setPhase(run.delivering ? 'pasting-only' : 'ready')
        })
        setPhase('ready')
      })
      .catch(() => {
        // Paste-and-wait remains available when agent identity cannot be verified.
      })
  }, [])

  const arm = useCallback(() => {
    const run = runRef.current
    if (!polishingRef.current || !run?.active || !run.target?.isCurrent() || run.delivering) {
      return
    }
    run.armed = true
    setPhase('armed')
  }, [])

  const disarm = useCallback(() => {
    const run = runRef.current
    if (!run?.active || run.submitting) {
      return
    }
    run.armed = false
    setPhase(run.delivering ? 'pasting-only' : run.target ? 'ready' : 'unavailable')
  }, [])

  const deliver = useCallback(
    async (text: string, agentText: string | undefined, polished: boolean): Promise<boolean> => {
      const run = runRef.current
      if (!run?.active || !run.armed || !run.target || !polished || !text.trim()) {
        return false
      }
      run.delivering = true
      setPhase('pasting')
      const result = await run.target.deliver(text, agentText, {
        shouldSubmit: () => run.active && run.armed,
        onSubmitting: () => {
          run.submitting = true
          setPhase('sending')
        }
      })
      if (result === 'undelivered') {
        copyUndeliveredDictation(agentText ?? text)
      }
      if (result === 'unconfirmed') {
        copyUndeliveredDictation(agentText ?? text, true)
      }
      if (result === 'pasted' && run.active && run.armed) {
        toast.error(
          translate(
            'dictation.send.failed',
            'Dictation could not be confirmed as sent. Check the original terminal before sending again.'
          )
        )
      }
      run.armed = false
      run.active = false
      run.stopWatching?.()
      if (runRef.current === run) {
        setPhase('unavailable')
      }
      return true
    },
    []
  )

  useEffect(() => {
    const heldEnters = new Set<string>()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Enter' && heldEnters.has(event.code)) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      const run = runRef.current
      if (!polishingRef.current || !run?.active || !run.target?.contains(event.target)) {
        return
      }
      if (event.isComposing || event.keyCode === 229) {
        disarm()
        return
      }
      if (
        event.key === 'Enter' &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        if (!run.target.isCurrent()) {
          return
        }
        heldEnters.add(event.code)
        event.preventDefault()
        event.stopImmediatePropagation()
        if (!event.repeat) {
          arm()
        }
      } else if (event.key === 'Escape' && run.armed && !run.submitting) {
        event.preventDefault()
        event.stopImmediatePropagation()
        disarm()
      } else if (
        (event.key.length === 1 && !event.ctrlKey && !event.metaKey) ||
        event.key === 'Backspace' ||
        event.key === 'Delete'
      ) {
        disarm()
      }
    }
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.key !== 'Enter' || !heldEnters.delete(event.code)) {
        return
      }
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const onEdit = (event: Event): void => {
      if (event.isTrusted && runRef.current?.target?.contains(event.target)) {
        disarm()
      }
    }
    const clearHeldEnters = (): void => heldEnters.clear()
    addAppKeyListener('keydown', onKeyDown)
    addAppKeyListener('keyup', onKeyUp)
    window.addEventListener('blur', clearHeldEnters)
    document.addEventListener('beforeinput', onEdit, true)
    document.addEventListener('paste', onEdit, true)
    document.addEventListener('compositionstart', onEdit, true)
    return () => {
      if (runRef.current) {
        runRef.current.active = false
      }
      runRef.current?.stopWatching?.()
      removeAppKeyListener('keydown', onKeyDown)
      removeAppKeyListener('keyup', onKeyUp)
      window.removeEventListener('blur', clearHeldEnters)
      document.removeEventListener('beforeinput', onEdit, true)
      document.removeEventListener('paste', onEdit, true)
      document.removeEventListener('compositionstart', onEdit, true)
    }
  }, [arm, disarm])

  return { phase, reset, arm, disarm, deliver }
}
