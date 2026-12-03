// @vitest-environment happy-dom

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  registerDictationTerminalSendTarget,
  type DictationSendControl
} from './dictation-terminal-send-target'
import { useDictationSendAfterPolish } from './use-dictation-send-after-polish'

vi.mock('@/i18n/i18n', () => ({ translate: (_key: string, fallback: string) => fallback }))
vi.mock('sonner', () => ({ toast: { message: vi.fn(), error: vi.fn() } }))

const target = { kind: 'terminal' as const, tabId: 'original', paneId: 1 }
let unregister: () => void
let textarea: HTMLTextAreaElement
let submitted: string[]
let afterPaste: () => Promise<void>
let unconfirmed: boolean
let clipboard: string
let userInput: () => void

beforeEach(() => {
  textarea = document.createElement('textarea')
  document.body.append(textarea)
  submitted = []
  unconfirmed = false
  clipboard = ''
  vi.stubGlobal('api', {
    ui: {
      writeClipboardText: async (text: string) => {
        clipboard = text
      }
    }
  })
  afterPaste = async () => undefined
  unregister = registerDictationTerminalSendTarget('original', async () => ({
    contains: (element) => element === textarea,
    isCurrent: () => true,
    watchUserInput: (listener) => {
      userInput = listener
      return () => {
        userInput = () => undefined
      }
    },
    deliver: async (
      text: string,
      _agentText: string | undefined,
      control: DictationSendControl
    ) => {
      if (unconfirmed) {
        return 'unconfirmed'
      }
      await afterPaste()
      if (!control.shouldSubmit()) {
        return 'pasted'
      }
      control.onSubmitting()
      submitted.push(text)
      return 'sent'
    }
  }))
})
afterEach(() => {
  cleanup()
  unregister()
  textarea.remove()
  vi.unstubAllGlobals()
})

async function setup() {
  const hook = renderHook(({ polishing }) => useDictationSendAfterPolish(polishing), {
    initialProps: { polishing: false }
  })
  await act(async () => hook.result.current.reset(target))
  hook.rerender({ polishing: true })
  return hook
}

function key(element: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    code: key,
    bubbles: true,
    cancelable: true,
    ...init
  })
  element.dispatchEvent(event)
  return event
}

describe('send after polishing', () => {
  it('preserves the armed status of a new dictation when an older paste settles', async () => {
    const hook = await setup()
    const gate = Promise.withResolvers<void>()
    afterPaste = () => gate.promise
    act(() => hook.result.current.arm())
    let delivery: Promise<boolean> | undefined
    act(() => {
      delivery = hook.result.current.deliver('Old words', undefined, true)
    })
    await act(async () => hook.result.current.reset(target))
    act(() => hook.result.current.arm())
    await act(async () => {
      gate.resolve()
      await delivery
    })
    expect(hook.result.current.phase).toBe('armed')
    await act(async () => {
      await hook.result.current.deliver('New words', undefined, true)
    })
    expect(submitted).toEqual(['New words'])
  })
  it('disarms for native terminal input that does not emit a DOM key event', async () => {
    const hook = await setup()
    act(() => hook.result.current.arm())
    act(() => userInput())
    let handled = true
    await act(async () => {
      handled = await hook.result.current.deliver('Complete words', undefined, true)
    })
    expect(handled).toBe(false)
    expect(submitted).toEqual([])
  })
  it('preserves the complete transcript on an uncertain delivery without requesting another paste', async () => {
    unconfirmed = true
    const hook = await setup()
    act(() => hook.result.current.arm())
    let handled = false
    await act(async () => {
      handled = await hook.result.current.deliver(
        'Complete words',
        '<dictated-text>Complete words</dictated-text>',
        true
      )
    })
    expect(handled).toBe(true)
    expect(clipboard).toBe('<dictated-text>Complete words</dictated-text>')
    expect(submitted).toEqual([])
  })
  it('keeps sending opt-in and resets the choice for the next dictation', async () => {
    const hook = await setup()
    let handled = true
    await act(async () => {
      handled = await hook.result.current.deliver('Complete words', undefined, true)
    })
    expect(handled).toBe(false)
    await act(async () => hook.result.current.arm())
    await act(async () => hook.result.current.reset(target))
    await act(async () => {
      handled = await hook.result.current.deliver('Next words', undefined, true)
    })
    expect(handled).toBe(false)
    expect(submitted).toEqual([])
  })

  it('holds Enter until the polished text is delivered and submits it once', async () => {
    const hook = await setup()
    let event: KeyboardEvent | undefined
    act(() => {
      event = key(textarea, 'Enter')
      key(textarea, 'Enter', { repeat: true })
    })
    expect(event?.defaultPrevented).toBe(true)
    expect(submitted).toEqual([])
    await act(async () => {
      await hook.result.current.deliver('Complete words', undefined, true)
    })
    expect(submitted).toEqual(['Complete words'])
  })

  it('does not capture Enter in a different input or IME confirmation', async () => {
    const hook = await setup()
    const other = document.createElement('input')
    document.body.append(other)
    let prevented = false
    act(() => {
      prevented =
        key(other, 'Enter').defaultPrevented ||
        key(textarea, 'Enter', { isComposing: true }).defaultPrevented
    })
    expect(prevented).toBe(false)
    expect(hook.result.current.phase).toBe('ready')
    other.remove()
  })

  it.each(['Escape', 'x', 'Backspace'])(
    'disarms when %s is pressed in the original terminal',
    async (value) => {
      const hook = await setup()
      act(() => hook.result.current.arm())
      act(() => {
        key(textarea, value)
      })
      await act(async () => {
        await hook.result.current.deliver('Complete words', undefined, true)
      })
      expect(submitted).toEqual([])
      expect(hook.result.current.phase).toBe('ready')
    }
  )

  it('keeps sending armed when focus moves to another input', async () => {
    const hook = await setup()
    act(() => hook.result.current.arm())
    const other = document.createElement('input')
    document.body.append(other)
    other.focus()
    act(() => {
      key(other, 'x')
    })
    await act(async () => {
      await hook.result.current.deliver('Complete words', undefined, true)
    })
    expect(submitted).toEqual(['Complete words'])
    other.remove()
  })

  it('omits submission if Undo is clicked while the paste is in flight', async () => {
    const hook = await setup()
    const gate = Promise.withResolvers<void>()
    afterPaste = () => gate.promise
    act(() => hook.result.current.arm())
    let delivery: Promise<boolean> | undefined
    act(() => {
      delivery = hook.result.current.deliver('Complete words', undefined, true)
    })
    act(() => hook.result.current.disarm())
    await act(async () => {
      gate.resolve()
      await delivery
    })
    expect(submitted).toEqual([])
  })

  it.each([
    ['raw fallback', 'Raw words', false],
    ['empty polish', '', true]
  ] as const)('never submits %s', async (_label, text, polished) => {
    const hook = await setup()
    act(() => hook.result.current.arm())
    let handled = true
    await act(async () => {
      handled = await hook.result.current.deliver(text, undefined, polished)
    })
    expect(handled).toBe(false)
    expect(submitted).toEqual([])
  })
})
