import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeAnnotation } from '@/store/slices/browser/annotations/browser-annotation-test-fixture'
import type { BrowserSetAnnotationViewportBridgeArgs } from '../../../../../shared/browser/annotations/browser-annotation-viewport-bridge'
import { syncGuestAnnotationViewportBridge } from './viewport/guest-annotation-viewport-bridge'

afterEach(() => vi.unstubAllGlobals())

function createBridge() {
  const setAnnotationViewportBridge = vi
    .fn<(args: BrowserSetAnnotationViewportBridgeArgs) => Promise<void>>()
    .mockResolvedValue(undefined)
  vi.stubGlobal('window', { api: { browser: { setAnnotationViewportBridge } } })
  const notes = [makeAnnotation('page-1', 'old'), makeAnnotation('page-1', 'fresh')]
  return { setAnnotationViewportBridge, notes }
}

describe('badges re-pinned by selector', () => {
  it('draws a re-found note at its new place, even without geometry from this document', () => {
    const { setAnnotationViewportBridge, notes } = createBridge()
    const moved = { x: 5, y: 600, width: 80, height: 20 }
    syncGuestAnnotationViewportBridge({
      toolTargetId: 'page-1',
      annotations: notes,
      currentDocument: { markerIds: [], url: 'https://example.com' },
      anchors: { old: { id: 'old', isFixed: false, rectPage: moved, rectViewport: moved } },
      pendingPayload: null,
      surfaceActive: true,
      token: 'token'
    })
    expect(setAnnotationViewportBridge).toHaveBeenLastCalledWith(
      expect.objectContaining({
        enabled: true,
        // fork: upstream markers also carry a kind and a label.
        markers: [
          expect.objectContaining({
            id: 'old',
            index: 0,
            isFixed: false,
            rectPage: moved,
            rectViewport: moved
          })
        ]
      })
    )
  })
})
