import { describe, expect, it, vi } from 'vitest'

const insertText = vi.fn(async (..._args: unknown[]) => true)
vi.mock('./dictation-insertion-target', () => ({ insertText }))
vi.mock('sonner', () => ({ toast: { message: vi.fn(), error: vi.fn() } }))

const { createDictationTranscriptDelivery } = await import('./dictation-transcript-delivery')

const target = { kind: 'terminal', tabId: 'tab', paneId: 1 } as never

describe('dictation delivery marked for an agent', () => {
  it('lands held words once, wrapped as heard, when cleanup did not run', async () => {
    insertText.mockClear()
    const marker = vi.fn((text: string, cleaned: boolean) => `<m cleaned="${cleaned}">${text}</m>`)
    const deliver = createDictationTranscriptDelivery(true, marker)
    deliver('first part', target)
    deliver('second part', target)
    expect(insertText).not.toHaveBeenCalled()
    deliver.releaseHeld()
    await deliver.settled()
    expect(insertText).toHaveBeenCalledTimes(1)
    expect(insertText.mock.calls[0][0]).toBe('first part second part')
    expect(insertText.mock.calls[0][3]).toBe('<m cleaned="false">first part second part</m>')
  })

  it('wraps the cleaned words, noted as cleaned', async () => {
    insertText.mockClear()
    const deliver = createDictationTranscriptDelivery(true, (text, cleaned) =>
      cleaned ? `cleaned:${text}` : `heard:${text}`
    )
    deliver('teh words', target)
    deliver.releaseHeld('the words')
    await deliver.settled()
    expect(insertText.mock.calls[0][0]).toBe('the words')
    expect(insertText.mock.calls[0][3]).toBe('cleaned:the words')
  })
})
