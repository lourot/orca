import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { expect, it } from 'vitest'
import {
  useBrowserSelectionLifecycle,
  type BrowserSelectionLifecycle
} from './use-browser-selection-lifecycle'

it('drops the old range on navigation but keeps selection support until the stream changes', () => {
  const args = {
    clearLongPressTimer: () => {},
    frameMetadata: { deviceWidth: 360, deviceHeight: 720 },
    handlePageEvent: () => false,
    client: null,
    worktreeId: 'workspace',
    layout: { width: 360, height: 720 },
    viewMode: 'mobile',
    foregroundVisit: 1
  }
  let lifecycle: BrowserSelectionLifecycle
  function Pane({ page = 'one', url = 'https://example.test/', loading = false }) {
    lifecycle = useBrowserSelectionLifecycle({
      ...args,
      tab: { browserPageId: page, url, loading }
    })
    return null
  }

  let root: ReactTestRenderer
  act(() => {
    root = create(<Pane loading />)
  })
  try {
    const { stream, handleStreamEvent, dismissRef } = lifecycle!
    handleStreamEvent({ type: 'ready', textSelection: true })
    let selected = true
    dismissRef.current = () => {
      selected = false
    }
    act(() => root.update(<Pane />))
    expect(stream.current.supported).toBe(true)
    expect(selected).toBe(false)

    selected = true
    act(() => root.update(<Pane url="https://example.test/#section" />))
    expect(stream.current.supported).toBe(true)
    expect(selected).toBe(false)

    act(() => root.update(<Pane page="two" />))
    expect(stream.current.supported).toBe(false)
    handleStreamEvent({ type: 'ready' })
    expect(stream.current.supported).toBe(false)
    handleStreamEvent({ type: 'ready', textSelection: true })
    expect(stream.current).toEqual({ supported: true, shown: true })
  } finally {
    act(() => root.unmount())
  }
})
