// @vitest-environment happy-dom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DictationCleanupResult, DictationState } from '../../../../shared/speech-types'

type SpeechHandlers = {
  currentSessionId: () => string | null
  onFinal: (text: string) => void
  onStopped: (sessionId: string) => void
  onError: (sessionId: string, error: string) => void
}
type ControlHandlers = { toggle: () => void; enterQueues: (event: KeyboardEvent) => boolean }

const mocks = vi.hoisted(() => {
  const state = {
    dictationState: 'idle' as DictationState,
    settings: {} as Record<string, unknown>,
    keybindings: {},
    setDictationState: (next: DictationState) => {
      state.dictationState = next
    },
    setLiveText: () => undefined,
    recordFeatureInteraction: () => undefined
  }
  return {
    state,
    target: { kind: 'terminal' as const, tabId: 'tab-1', paneId: 1, pane: {} as HTMLElement },
    insertText: vi.fn(async (..._args: unknown[]) => true),
    rawEnter: vi.fn(),
    current: true,
    copyUndeliveredDictation: vi.fn<(text: string) => void>(),
    speech: null as SpeechHandlers | null,
    controls: null as ControlHandlers | null,
    indicatorProps: {} as { onSkipPolish?: () => void }
  }
})

vi.mock('@/store', () => ({
  useAppStore: Object.assign(
    (selector: (state: typeof mocks.state) => unknown) => selector(mocks.state),
    { getState: () => mocks.state }
  )
}))
vi.mock('@/hooks/use-audio-capture', () => ({
  useAudioCapture: () => ({
    start: async () => ({}),
    stop: () => undefined,
    finish: async () => undefined,
    flushBufferedAudio: async () => undefined,
    discardBufferedAudio: () => undefined,
    getCapturedChunkCount: () => 1,
    getLastSpeechAt: () => 0
  })
}))
vi.mock('./dictation-insertion-target', () => ({
  captureInsertionTarget: () => mocks.target,
  insertText: mocks.insertText,
  pressDictationTerminalEnter: mocks.rawEnter
}))
vi.mock('./dictation-terminal-send-target', () => ({
  captureDictationTerminalSendTarget: async () => ({
    contains: () => true,
    isCurrent: () => mocks.current,
    watchUserInput: () => () => undefined,
    deliver: async (text: string, agentText: string | undefined) => {
      await mocks.insertText(text, mocks.target, '', agentText)
      return 'pasted'
    }
  })
}))
vi.mock('./dictation-undelivered-copy', () => ({
  copyUndeliveredDictation: mocks.copyUndeliveredDictation
}))
vi.mock('./dictation-context', () => ({ captureDictationContext: () => undefined }))
vi.mock('./dictation-pill-anchor', () => ({ dictationPillAnchorFor: () => null }))
vi.mock('./use-dictation-speech-model-setup', () => ({
  useDictationSpeechModelSetup: () => ({
    setupTarget: null,
    closeSetup: () => undefined,
    invalidatePendingStart: () => undefined,
    readyToRecord: async () => true
  })
}))
vi.mock('./use-dictation-speech-events', () => ({
  useDictationSpeechEvents: (handlers: SpeechHandlers) => {
    mocks.speech = handlers
  }
}))
vi.mock('./use-dictation-controls', () => ({
  useDictationControls: (_voice: unknown, _state: unknown, handlers: ControlHandlers) => {
    mocks.controls = handlers
  }
}))
vi.mock('./use-hold-dictation-gesture', () => ({ useHoldDictationGesture: () => undefined }))
vi.mock('./use-dictation-silence-stop', () => ({ useDictationSilenceStop: () => undefined }))
vi.mock('./dictation-toasts', () => ({
  dictationStartFailureKind: () => null,
  showDictationDisabledToast: vi.fn(),
  showDictationNoModelToast: vi.fn(),
  showCloudLimitToast: vi.fn(),
  showDictationStartErrorToast: vi.fn(),
  showMicrophoneDisconnectedToast: vi.fn(),
  showMicrophoneFallbackToast: vi.fn(),
  showNoSpeechDetectedToast: vi.fn(),
  showRetryOverlapUnmatchedToast: vi.fn(),
  showSpeechErrorToast: vi.fn()
}))
vi.mock('./DictationIndicator', () => ({
  DictationIndicator: (props: { onSkipPolish?: () => void }) => {
    mocks.indicatorProps.onSkipPolish = props.onSkipPolish
    return null
  }
}))
vi.mock('sonner', () => ({
  toast: Object.assign(() => undefined, { message: () => undefined, error: () => undefined })
}))

import { DictationController } from './DictationController'
import { wrapDictationForAgent } from './dictation-agent-disclaimer'

let root: Root | null = null
let finalsAfterStop: string[] = []
let cleanupTranscript: ReturnType<
  typeof vi.fn<(sessionId: string, transcript: string) => Promise<DictationCleanupResult>>
>
let cancelCleanup: ReturnType<typeof vi.fn<(sessionId: string) => Promise<void>>>

function pressDictationKey(): void {
  mocks.controls?.toggle()
}

/** A final for the session currently being dictated. */
function emitFinal(text: string): void {
  if (mocks.speech?.currentSessionId()) {
    mocks.speech.onFinal(text)
  }
}

function emitError(error: string): void {
  const sessionId = mocks.speech?.currentSessionId()
  if (sessionId) {
    mocks.speech?.onError(sessionId, error)
  }
}

/** `'absent'` stands for settings saved before the switch existed. */
async function mount(
  transcriptCleanupEnabled: boolean,
  markDictatedTextForAgents: boolean | 'absent' = false
): Promise<void> {
  mocks.state.settings = {
    voice: {
      enabled: true,
      sttModel: 'model',
      dictationMode: 'toggle',
      transcriptCleanupEnabled,
      ...(markDictatedTextForAgents === 'absent' ? {} : { markDictatedTextForAgents })
    }
  }
  root = createRoot(document.createElement('div'))
  await act(async () => {
    root?.render(<DictationController />)
  })
}

async function startListening(): Promise<void> {
  await act(async () => pressDictationKey())
  await vi.waitFor(() => expect(mocks.state.dictationState).toBe('listening'))
}

/** Dictates one session: `during` arrive while listening, `after` once stop is requested. */
async function dictate(during: string[], after: string[]): Promise<void> {
  finalsAfterStop = after
  await startListening()
  for (const text of during) {
    emitFinal(text)
  }
  await act(async () => pressDictationKey())
}

async function waitForIdle(): Promise<void> {
  await vi.waitFor(() => expect(mocks.state.dictationState).toBe('idle'))
}

function inserted(text: string, agentText?: string, previousText = ''): unknown[] {
  return [text, mocks.target, previousText, agentText]
}

beforeEach(() => {
  mocks.state.dictationState = 'idle'
  mocks.insertText.mockClear()
  mocks.rawEnter.mockReset()
  mocks.current = true
  mocks.copyUndeliveredDictation.mockReset()
  mocks.indicatorProps.onSkipPolish = undefined
  finalsAfterStop = []
  cleanupTranscript = vi.fn(async () => ({ ok: true as const, text: 'Cleaned text.' }))
  cancelCleanup = vi.fn(async () => undefined)
  vi.stubGlobal('api', {
    ui: { writeClipboardText: async () => undefined },
    speech: {
      startDictation: async () => undefined,
      cancelDictation: async () => undefined,
      stopDictation: async (sessionId: string) => {
        for (const text of finalsAfterStop) {
          emitFinal(text)
        }
        mocks.speech?.onStopped(sessionId)
      },
      cleanupTranscript,
      cancelCleanup
    }
  })
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  vi.unstubAllGlobals()
})

describe('DictationController transcript cleanup', () => {
  it.each(['polished', 'raw', 'replaced'] as const)(
    'does not release an Enter queued before %s cleanup through the raw terminal path',
    async (outcome) => {
      const pane = document.createElement('div')
      pane.className = 'pane'
      pane.dataset.paneId = '1'
      const input = document.createElement('textarea')
      input.className = 'xterm-helper-textarea'
      pane.append(input)
      mocks.target.pane = pane
      if (outcome === 'raw') {
        cleanupTranscript.mockResolvedValue({ ok: false, error: 'unavailable' })
      }
      await mount(true)
      await startListening()
      emitFinal('Keep these words')
      if (outcome === 'replaced') {
        mocks.current = false
      }
      const enter = new KeyboardEvent('keydown', { key: 'Enter' })
      Object.defineProperty(enter, 'target', { value: input })
      await act(async () => {
        expect(mocks.controls?.enterQueues(enter)).toBe(true)
        pressDictationKey()
      })
      await waitForIdle()

      expect(mocks.rawEnter).not.toHaveBeenCalled()
      if (outcome === 'replaced') {
        expect(mocks.insertText).not.toHaveBeenCalled()
        expect(mocks.copyUndeliveredDictation).toHaveBeenCalledWith('Cleaned text.')
      } else {
        expect(mocks.insertText.mock.calls).toEqual([
          inserted(outcome === 'raw' ? 'Keep these words' : 'Cleaned text.')
        ])
      }
    }
  )

  it('keeps a new recording active when an errored recording finishes polishing late', async () => {
    const oldPolish = Promise.withResolvers<DictationCleanupResult>()
    cleanupTranscript.mockImplementationOnce(() => oldPolish.promise)
    await mount(true)
    await dictate(['Old words'], [])
    await vi.waitFor(() => expect(mocks.state.dictationState).toBe('polishing'))
    await act(async () => emitError('worker disconnected'))
    await waitForIdle()
    await startListening()
    emitFinal('New words')
    await act(async () => oldPolish.resolve({ ok: true, text: 'Cleaned old words' }))

    expect(mocks.state.dictationState).toBe('listening')
    expect(mocks.copyUndeliveredDictation.mock.calls).toEqual([['Cleaned old words']])
    await act(async () => pressDictationKey())
    await waitForIdle()
    expect(mocks.insertText.mock.calls).toEqual([inserted('Cleaned text.')])
  })

  it('inserts the cleaned text once, after finals from both listening and stop', async () => {
    await mount(true)
    await dictate(['so I want'], ['open or car'])
    await waitForIdle()

    expect(cleanupTranscript).toHaveBeenCalledExactlyOnceWith('1', 'so I want open or car')
    expect(mocks.insertText.mock.calls).toEqual([inserted('Cleaned text.')])
  })

  it.each([
    ['an error result', async () => ({ ok: false as const, error: 'agent missing' })],
    [
      'a rejected IPC call',
      async (): Promise<DictationCleanupResult> => {
        throw new Error('ipc down')
      }
    ]
  ])('inserts the raw text once on %s', async (_case, implementation) => {
    cleanupTranscript.mockImplementation(implementation)
    await mount(true)
    await dictate(['so I want'], ['open or car'])
    await waitForIdle()

    expect(mocks.insertText.mock.calls).toEqual([inserted('so I want open or car')])
  })

  it('inserts the raw text once and cancels the agent when skipped', async () => {
    cleanupTranscript.mockImplementation(() => new Promise(() => undefined))
    await mount(true)
    await dictate(['so I want'], [])
    await vi.waitFor(() => expect(mocks.state.dictationState).toBe('polishing'))
    await act(async () => mocks.indicatorProps.onSkipPolish?.())
    await waitForIdle()

    expect(mocks.insertText.mock.calls).toEqual([inserted('so I want')])
    expect(cancelCleanup).toHaveBeenCalledWith('1')
  })

  it('inserts the buffered raw text once when speech fails mid-dictation', async () => {
    await mount(true)
    await startListening()
    emitFinal('so I want')
    await act(async () => emitError('worker crashed'))
    await waitForIdle()

    expect(cleanupTranscript).not.toHaveBeenCalled()
    expect(mocks.insertText.mock.calls).toEqual([inserted('so I want')])
  })

  it('marks polished text for the agent by default, including settings saved before the switch', async () => {
    await mount(true, 'absent')
    await dictate(['so I want'], [])
    await waitForIdle()

    expect(mocks.insertText.mock.calls).toEqual([
      inserted('Cleaned text.', wrapDictationForAgent('Cleaned text.', mocks.target, true) ?? '')
    ])
  })

  it('marks the raw fallback as not cleaned up', async () => {
    cleanupTranscript.mockImplementation(async () => ({
      ok: false as const,
      error: 'agent missing'
    }))
    await mount(true, true)
    await dictate(['so I want'], [])
    await waitForIdle()

    expect(mocks.insertText.mock.calls).toEqual([
      inserted('so I want', wrapDictationForAgent('so I want', mocks.target, false) ?? '')
    ])
  })

  it('marks the buffered raw text as not cleaned up when speech fails mid-dictation', async () => {
    await mount(true, true)
    await startListening()
    emitFinal('so I want')
    await act(async () => emitError('worker crashed'))
    await waitForIdle()

    expect(mocks.insertText.mock.calls).toEqual([
      inserted('so I want', wrapDictationForAgent('so I want', mocks.target, false) ?? '')
    ])
  })

  it('inserts the transcript once, marked as unpolished, when cleanup is off', async () => {
    await mount(false, true)
    await dictate(['so I want'], ['open or car'])
    await waitForIdle()

    expect(cleanupTranscript).not.toHaveBeenCalled()
    expect(mocks.insertText.mock.calls).toEqual([
      inserted(
        'so I want open or car',
        wrapDictationForAgent('so I want open or car', mocks.target, false) ?? ''
      )
    ])
  })

  it('inserts each final as it arrives, unmarked, when cleanup and marking are off', async () => {
    await mount(false, false)
    await dictate(['so I want'], ['open or car'])
    await waitForIdle()

    expect(cleanupTranscript).not.toHaveBeenCalled()
    expect(mocks.insertText.mock.calls).toEqual([
      inserted('so I want'),
      inserted('open or car', undefined, 'so I want')
    ])
  })
})
