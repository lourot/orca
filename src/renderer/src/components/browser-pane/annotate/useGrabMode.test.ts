// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'

function createReactHookHarness() {
  const refs: { current: unknown }[] = []
  const states: unknown[] = []
  const effects: { effect: () => void | (() => void); deps: readonly unknown[] | undefined }[] = []
  let refIndex = 0
  let stateIndex = 0

  return {
    beginRender: () => {
      refIndex = 0
      stateIndex = 0
      effects.length = 0
    },
    effects,
    react: {
      useCallback: <T extends (...args: never[]) => unknown>(callback: T): T => callback,
      useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => {
        effects.push({ effect, deps })
      },
      useLayoutEffect: () => {},
      useEffectEvent: <T extends (...args: never[]) => unknown>(callback: T): T => callback,
      useRef: <T>(initialValue: T): { current: T } => {
        const index = refIndex
        refIndex += 1
        refs[index] ??= { current: initialValue }
        return refs[index] as { current: T }
      },
      useState: <T>(initialValue: T): [T, (value: T) => void] => {
        const index = stateIndex
        stateIndex += 1
        states[index] ??= initialValue
        return [
          states[index] as T,
          (value: T) => {
            states[index] = value
          }
        ]
      }
    }
  }
}

describe('useGrabMode', () => {
  afterEach(() => {
    vi.doUnmock('react')
    vi.doUnmock('@/hooks/useMountedRef')
    vi.resetModules()
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('opens the pick without a screenshot when the capture never answers', async () => {
    vi.useFakeTimers()
    try {
      const harness = createReactHookHarness()
      vi.doMock('react', () => harness.react)
      vi.doMock('@/hooks/useMountedRef', () => ({
        useMountedRef: () => ({ current: true })
      }))
      vi.stubGlobal('window', {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        api: {
          browser: {
            setGrabMode: vi.fn(async () => ({ ok: true })),
            awaitGrabSelection: vi.fn().mockResolvedValueOnce({
              kind: 'selected',
              payload: { target: { rectViewport: { x: 0, y: 0, width: 1, height: 1 } } }
            }),
            captureSelectionScreenshot: vi.fn(() => new Promise(() => {})),
            cancelGrab: vi.fn()
          }
        }
      })
      const { useGrabMode } = await import('./useGrabMode')
      const render = () => {
        harness.beginRender()
        // oxlint-disable-next-line react-hooks/rules-of-hooks -- test harness mocks React's hook dispatcher directly.
        return useGrabMode('page-1')
      }

      render().toggle()
      await vi.advanceTimersByTimeAsync(4_000)

      const grab = render()
      expect(grab.state).toBe('confirming')
      expect(grab.payload?.screenshot).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
