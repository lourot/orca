import { useMemo, useState } from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { DictationIndicator } from './DictationIndicator'
import { publishDictationMeter, resetDictationMeter } from './dictation-meter-store'
import type { DictationFailureKind } from './dictation-toasts'
import type { SpeechModelUpdateTarget } from './speech-model-update-target'
import type { SpeechModelManifest, SpeechModelState } from '../../../../shared/speech/speech-types'
import type { DictationQueuedSendKind } from './use-dictation-queued-send'
import type { DictationSendPhase } from './use-dictation-send-after-polish'

function PaneWithPill({
  captureLive = true,
  failure = null,
  queued = null,
  setup = null,
  sendPhase
}: {
  captureLive?: boolean
  failure?: DictationFailureKind | null
  queued?: DictationQueuedSendKind | null
  setup?: SpeechModelUpdateTarget | null
  sendPhase?: DictationSendPhase
}) {
  const [pane, setPane] = useState<HTMLElement | null>(null)
  const anchor = useMemo(
    () => (pane ? { element: pane, placement: 'over' as const } : null),
    [pane]
  )
  return (
    <div ref={setPane} className="relative h-28 w-full bg-background">
      {anchor ? (
        <DictationIndicator
          captureLive={captureLive}
          anchor={anchor}
          failure={failure}
          queued={queued}
          cleanup={{
            cleaning,
            notice: notice ? { kind: notice, anchor } : null,
            dismissNotice: () => {}
          }}
          setup={setup}
          onSetupClose={() => {}}
          sendPhase={sendPhase}
          onArmSend={() => {}}
          onUndoSend={() => {}}
          onSkipPolish={() => {}}
        />
      ) : null}
    </div>
  )
}

export const listening = defineFixture({
  width: 720,
  store: { dictationState: 'listening' },
  setup: () => publishDictationMeter({ level: 0.5, isSpeaking: true, isClipping: false }),
  render: () => <PaneWithPill />
})

export const startingBeforeMic = defineFixture({
  width: 720,
  store: { dictationState: 'starting' },
  setup: resetDictationMeter,
  render: () => <PaneWithPill captureLive={false} />
})

export const liveText = defineFixture({
  width: 720,
  store: {
    dictationState: 'listening',
    liveText: {
      committed: 'It should go back to the page you came from.',
      tentative: 'Check where returnTo gets dropped',
      speechPending: false
    }
  },
  setup: () => publishDictationMeter({ level: 0.6, isSpeaking: true, isClipping: false }),
  render: () => <PaneWithPill />
})

export const committedText = defineFixture({
  width: 720,
  store: {
    dictationState: 'listening',
    liveText: {
      committed: 'It should go back to the page you came from. Check where returnTo gets dropped.',
      tentative: '',
      speechPending: false
    }
  },
  setup: () => publishDictationMeter({ level: 0.2, isSpeaking: false, isClipping: false }),
  render: () => <PaneWithPill />
})

export const pendingSpeech = defineFixture({
  width: 720,
  store: {
    dictationState: 'listening',
    liveText: {
      committed: 'It should go back to the page you came from.',
      tentative: '',
      speechPending: true
    }
  },
  setup: () => publishDictationMeter({ level: 0.6, isSpeaking: true, isClipping: false }),
  render: () => <PaneWithPill />
})

export const pendingFirstWords = defineFixture({
  width: 720,
  store: {
    dictationState: 'listening',
    liveText: { committed: '', tentative: '', speechPending: true }
  },
  setup: () => publishDictationMeter({ level: 0.6, isSpeaking: true, isClipping: false }),
  render: () => <PaneWithPill />
})

export const tooLoud = defineFixture({
  width: 720,
  store: { dictationState: 'listening' },
  setup: () => publishDictationMeter({ level: 1, isSpeaking: true, isClipping: true }),
  render: () => <PaneWithPill />
})

export const finishing = defineFixture({
  width: 720,
  store: { dictationState: 'stopping' },
  setup: resetDictationMeter,
  render: () => <PaneWithPill />
})

export const transcribeFailed = defineFixture({
  width: 720,
  store: { dictationState: 'error' },
  render: () => <PaneWithPill failure="transcribe" />
})

export const modelFailed = defineFixture({
  width: 720,
  store: { dictationState: 'error' },
  render: () => <PaneWithPill failure="settings" />
})

export const cleaningUp = defineFixture({
  width: 520,
  store: {
    dictationState: 'stopping',
    liveText: {
      committed: 'move the retry into the worker at four scratch that at five',
      tentative: '',
      speechPending: false
    }
  },
  setup: resetDictationMeter,
  render: () => <PaneWithPill cleaning />
})

export const cleanupFailed = defineFixture({
  width: 520,
  store: { dictationState: 'idle' },
  render: () => <PaneWithPill notice="failed" />
})

export const cleanupTimedOut = defineFixture({
  width: 520,
  store: { dictationState: 'idle' },
  render: () => <PaneWithPill notice="timed-out" />
})

export const queuedChatSend = defineFixture({
  width: 720,
  store: { dictationState: 'stopping' },
  setup: resetDictationMeter,
  render: () => <PaneWithPill queued="chat" />
})

export const queuedTerminalEnter = defineFixture({
  width: 720,
  store: { dictationState: 'stopping' },
  setup: resetDictationMeter,
  render: () => <PaneWithPill queued="terminal" />
})

function polishing(sendPhase: DictationSendPhase) {
  return defineFixture({
    width: 720,
    store: {
      dictationState: 'polishing',
      liveText: { committed: 'so I want to open the car', tentative: '', speechPending: false }
    },
    setup: resetDictationMeter,
    render: () => <PaneWithPill sendPhase={sendPhase} />
  })
}

export const polishingWithoutSend = polishing('unavailable')
export const polishingPasteAndWait = polishing('ready')
export const polishingSendWhenReady = polishing('armed')
export const polishingPasting = polishing('pasting')
export const polishingUndoDuringPaste = polishing('pasting-only')
export const polishingSending = polishing('sending')

function speechModel(id: string, label: string): SpeechModelManifest {
  return {
    id,
    label,
    type: 'transducer',
    provider: 'local',
    language: 'en',
    languages: ['en'],
    sampleRate: 16000,
    streaming: false,
    sizeBytes: 740_000_000
  }
}

const parakeet = speechModel('parakeet', 'Parakeet')
const updateTarget: SpeechModelUpdateTarget = { model: parakeet }
const retiredTarget: SpeechModelUpdateTarget = {
  model: parakeet,
  retired: speechModel('zipformer', 'Zipformer')
}

function mockSpeechDownloads(downloadModel: () => Promise<void> = () => new Promise(() => {})) {
  Object.assign(window.api.speech, {
    onDownloadProgress: () => () => {},
    getModelStates: async () => [],
    downloadModel
  })
}

function withParakeet(state: Omit<SpeechModelState, 'id'>) {
  return { modelStates: [{ id: 'parakeet', ...state }] }
}

export const setupNotice = defineFixture({
  width: 720,
  store: withParakeet({ status: 'not-downloaded', needsUpdate: true }),
  setup: () => mockSpeechDownloads(),
  render: () => <PaneWithPill setup={updateTarget} />
})

export const setupRetiredNotice = defineFixture({
  width: 720,
  store: withParakeet({ status: 'not-downloaded' }),
  setup: () => mockSpeechDownloads(),
  render: () => <PaneWithPill setup={retiredTarget} />
})

export const setupDownloading = defineFixture({
  width: 720,
  store: withParakeet({ status: 'downloading', progress: 0.42 }),
  setup: () => mockSpeechDownloads(),
  render: () => <PaneWithPill setup={updateTarget} />
})

export const setupDone = defineFixture({
  width: 720,
  store: withParakeet({ status: 'ready' }),
  setup: () => mockSpeechDownloads(),
  render: () => <PaneWithPill setup={updateTarget} />
})

export const setupDoneRetired = defineFixture({
  width: 720,
  store: withParakeet({ status: 'ready' }),
  setup: () => mockSpeechDownloads(),
  render: () => <PaneWithPill setup={retiredTarget} />
})

export const setupFailed = defineFixture({
  width: 720,
  store: withParakeet({ status: 'not-downloaded', needsUpdate: true }),
  setup: () => mockSpeechDownloads(() => Promise.reject(new Error('network'))),
  render: () => <PaneWithPill setup={updateTarget} />,
  interact: async (frame) => {
    frame.querySelector<HTMLButtonElement>('[data-testid="dictation-setup-pill"] button')?.click()
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
})
