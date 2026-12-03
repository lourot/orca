import { ShortcutKeyCombo } from '@/components/ShortcutKeyCombo'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useShortcutKeyDetails } from '@/hooks/useShortcutLabel'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'
import { Square } from 'lucide-react'
import { dispatchDictationControl } from './dictation-control-events'
import { DictationGrapes } from './DictationGrapes'
import { useDictationMeter } from './dictation-meter-store'
import type { DictationSendPhase } from './use-dictation-send-after-polish'

export function DictationIndicator({
  onSkipPolish,
  sendPhase = 'unavailable',
  onArmSend,
  onUndoSend
}: {
  /** Inserts the raw transcript instead of waiting for the cleanup agent. */
  onSkipPolish?: () => void
  sendPhase?: DictationSendPhase
  onArmSend?: () => void
  onUndoSend?: () => void
}) {
  const dictationState = useAppStore((state) => state.dictationState)
  const partialTranscript = useAppStore((state) => state.partialTranscript)
  const dictationMeter = useDictationMeter()
  const isHoldMode = useAppStore((state) => state.settings?.voice?.dictationMode === 'hold')
  const shortcut = useShortcutKeyDetails('voice.dictation')

  const isVisible = ['listening', 'starting', 'stopping', 'polishing'].includes(dictationState)
  if (!isVisible) {
    return null
  }

  const isListening = dictationState === 'listening'
  const isClipping = isListening && dictationMeter.isClipping
  const isSpeaking = isListening && dictationMeter.isSpeaking && !isClipping
  const isDelivering =
    sendPhase === 'pasting' || sendPhase === 'pasting-only' || sendPhase === 'sending'
  const isArmed = sendPhase === 'armed' || sendPhase === 'pasting'
  const lifecycleLabel =
    sendPhase === 'pasting-only'
      ? translate('dictation.indicator.pasting', 'Pasting…')
      : isDelivering
        ? translate('dictation.indicator.sending', 'Sending…')
        : isArmed && dictationState === 'polishing'
          ? translate('dictation.indicator.willSend', 'Polishing… Will send when ready')
          : dictationState === 'starting'
            ? translate('auto.components.dictation.DictationIndicator.7f3660a7ba', 'Starting mic…')
            : dictationState === 'stopping'
              ? translate('auto.components.dictation.DictationIndicator.f082d0cb9d', 'Processing…')
              : dictationState === 'polishing'
                ? translate('dictation.indicator.polishing', 'Polishing…')
                : translate('auto.components.dictation.DictationIndicator.3de5a129e7', 'Listening')
  const label = isClipping
    ? translate('auto.components.dictation.DictationIndicator.4977162383', 'Too loud')
    : isSpeaking
      ? translate('auto.components.dictation.DictationIndicator.25f2b7a6a5', 'Speaking')
      : lifecycleLabel
  const announcedLabel = isClipping ? label : lifecycleLabel
  const isPolishing = dictationState === 'polishing'
  const showSendActions = isPolishing && (sendPhase === 'ready' || isArmed)
  const canStop = dictationState !== 'stopping' && !isPolishing
  const showShortcut = !isHoldMode && shortcut.keys.length > 0
  const transcript = partialTranscript.trim()
  const stopLabel = translate(
    'auto.components.dictation.DictationIndicator.335e1bc6cb',
    'Stop dictation'
  )
  const skipButton =
    isPolishing && !isDelivering && onSkipPolish ? (
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="shrink-0 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          onUndoSend?.()
          onSkipPolish()
        }}
      >
        {translate('dictation.indicator.skipPolish', 'Skip')}
      </Button>
    ) : null

  return (
    <div
      data-testid="dictation-indicator"
      className={cn(
        'fixed bottom-12 left-1/2 z-50 -translate-x-1/2 overflow-hidden',
        'border border-border bg-popover/95 text-sm text-popover-foreground shadow-floating backdrop-blur',
        'transition-[width,border-radius,opacity] duration-200 ease-out motion-reduce:transition-none',
        transcript || (dictationState === 'polishing' && sendPhase !== 'unavailable')
          ? 'w-[min(28rem,calc(100vw-2rem))] rounded-xl'
          : 'max-w-[min(28rem,calc(100vw-2rem))] rounded-full',
        isClipping && 'border-destructive/40 text-destructive'
      )}
    >
      <div className="flex min-h-10 items-center gap-2 px-2 py-1">
        <DictationGrapes
          level={dictationMeter.level}
          active={dictationState !== 'stopping' && !isPolishing}
          transitioning={dictationState !== 'listening'}
        />
        <span aria-hidden className="min-w-0 flex-1 font-medium">
          {label}
        </span>
        <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcedLabel}
        </span>
        {canStop ? (
          <>
            <span aria-hidden className="ml-0.5 h-4 w-px shrink-0 bg-border" />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={stopLabel}
                  className="shrink-0 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => dispatchDictationControl('stop')}
                >
                  <Square className="size-3 fill-current" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={6} className="flex items-center gap-1.5">
                {stopLabel}
                {showShortcut ? (
                  <ShortcutKeyCombo keys={shortcut.keys} doubleTap={shortcut.doubleTap} />
                ) : null}
              </TooltipContent>
            </Tooltip>
          </>
        ) : null}
        {!showSendActions ? skipButton : null}
      </div>
      {showSendActions ? (
        <div className="flex items-center justify-end gap-1 border-t border-border px-2 py-1">
          <Button
            type="button"
            variant={isArmed ? 'ghost' : 'secondary'}
            size="xs"
            onMouseDown={(event) => event.preventDefault()}
            onClick={isArmed ? onUndoSend : onArmSend}
          >
            {isArmed
              ? translate('dictation.indicator.undoSend', 'Undo send')
              : translate('dictation.indicator.sendWhenReady', 'Send when ready')}
            {!isArmed ? <ShortcutKeyCombo keys={['Enter']} /> : null}
          </Button>
          {skipButton}
        </div>
      ) : null}
      {transcript ? (
        <p className="truncate border-t border-border px-3 py-2 text-xs text-muted-foreground">
          {transcript}
        </p>
      ) : null}
    </div>
  )
}
