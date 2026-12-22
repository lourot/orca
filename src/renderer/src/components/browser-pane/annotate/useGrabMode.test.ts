// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { syntheticGrabPayload } from './testing/synthetic-grab-payload.fixture'
import type { BrowserGuestToolsTransport } from './browser-guest-tools-transport'
import { useGrabMode } from './grab/useGrabMode'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('opens the pick without a screenshot when the capture never answers', async () => {
  vi.useFakeTimers()
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: { browser: { onGuestEscape: () => () => {} } }
  })
  const payload = {
    ...syntheticGrabPayload(),
    page: { ...syntheticGrabPayload().page, selectionId: 'selection-1' }
  }
  let selections = 0
  const transport: BrowserGuestToolsTransport = {
    setGrabMode: async () => ({ ok: true, clean: false }),
    awaitGrabSelection: ({ opId }) =>
      selections++ === 0
        ? Promise.resolve({ opId, kind: 'selected', payload })
        : new Promise(() => {}),
    grabPickedElementPresent: async () => true,
    cancelGrab: async () => true,
    captureSelectionScreenshot: () => new Promise(() => {}),
    extractHoverPayload: async () => ({ ok: false, reason: 'synthetic' }),
    setAnnotationViewportBridge: async () => true,
    onGrabPolicyRetired: () => () => {},
    onGrabModeToggle: () => () => {},
    onGrabActionShortcut: () => () => {}
  }
  const { result } = renderHook(() => useGrabMode('page-1', transport))

  act(() => result.current.toggle())
  await act(async () => {
    await vi.advanceTimersByTimeAsync(4_000)
  })

  expect(result.current.state).toBe('confirming')
  expect(result.current.payload?.screenshot).toBeNull()
})
