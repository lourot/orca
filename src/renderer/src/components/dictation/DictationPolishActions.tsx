import { ShortcutKeyCombo } from '@/components/ShortcutKeyCombo'
import { Button } from '@/components/ui/button'
import type { Translate } from '@/i18n/use-translate'
import type { DictationState } from '../../../../shared/speech-types'
import type { DictationSendPhase } from './use-dictation-send-after-polish'

export type DictationPolishProps = {
  sendPhase?: DictationSendPhase
  onArmSend?: () => void
  onUndoSend?: () => void
  /** Inserts the raw transcript instead of waiting for the cleanup agent. */
  onSkipPolish?: () => void
}

function isDelivering(sendPhase: DictationSendPhase): boolean {
  return sendPhase === 'pasting' || sendPhase === 'pasting-only' || sendPhase === 'sending'
}

function isArmed(sendPhase: DictationSendPhase): boolean {
  return sendPhase === 'armed' || sendPhase === 'pasting'
}

/** The pill's status while transcript cleanup or its explicit send runs; null otherwise. */
export function dictationPolishStatus(
  dictationState: DictationState,
  sendPhase: DictationSendPhase,
  t: Translate
): string | null {
  if (sendPhase === 'pasting-only') {
    return t('dictation.indicator.pasting', 'Pasting…')
  }
  if (isDelivering(sendPhase)) {
    return t('dictation.indicator.sending', 'Sending…')
  }
  if (dictationState !== 'polishing') {
    return null
  }
  return isArmed(sendPhase)
    ? t('dictation.indicator.willSend', 'Cleaning up… Will send when ready')
    : t('dictation.indicator.polishing', 'Cleaning up…')
}

/** Send-when-ready, its undo and Skip, shown in place of the finish button while polishing. */
export function DictationPolishActions({
  sendPhase = 'unavailable',
  onArmSend,
  onUndoSend,
  onSkipPolish,
  t
}: DictationPolishProps & { t: Translate }) {
  if (sendPhase === 'pasting-only' || sendPhase === 'sending') {
    return null
  }
  const armed = isArmed(sendPhase)
  const canSend = sendPhase === 'ready' || armed
  return (
    <span className="flex shrink-0 items-center gap-1">
      {canSend ? (
        <Button
          type="button"
          variant={armed ? 'ghost' : 'secondary'}
          size="xs"
          onClick={armed ? onUndoSend : onArmSend}
        >
          {armed
            ? t('dictation.indicator.undoSend', 'Undo send')
            : t('dictation.indicator.sendWhenReady', 'Send when ready')}
          {!armed ? <ShortcutKeyCombo keys={['Enter']} /> : null}
        </Button>
      ) : null}
      {onSkipPolish && sendPhase !== 'pasting' ? (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          onClick={() => {
            onUndoSend?.()
            onSkipPolish()
          }}
        >
          {t('dictation.indicator.skipPolish', 'Skip')}
        </Button>
      ) : null}
    </span>
  )
}
