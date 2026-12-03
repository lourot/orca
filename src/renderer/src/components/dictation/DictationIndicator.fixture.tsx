import { defineFixture } from '../../component-fixtures/component-fixture'
import { DictationIndicator } from './DictationIndicator'
import type { DictationSendPhase } from './use-dictation-send-after-polish'

/** Fixed indicators need a bounded viewport in the fixture explorer. */
function indicator(phase: DictationSendPhase) {
  return defineFixture({
    width: 320,
    store: { dictationState: 'polishing' },
    render: () => (
      <div className="relative h-40 [&>div]:absolute [&>div]:w-[calc(100%_-_2rem)]">
        <DictationIndicator
          sendPhase={phase}
          onArmSend={() => {}}
          onUndoSend={() => {}}
          onSkipPolish={() => {}}
        />
      </div>
    )
  })
}

export const pasteAndWait = indicator('ready')
export const sendWhenReady = indicator('armed')
export const pasting = indicator('pasting')
export const undoDuringPaste = indicator('pasting-only')
export const sending = indicator('sending')
