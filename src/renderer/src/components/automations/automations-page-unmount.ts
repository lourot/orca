import { act } from 'react'
import type { Root } from 'react-dom/client'

/** Unmounts one rendered page and forgets its root, so the harness's afterEach skips it. */
export function pageUnmounter(root: Root, roots: Root[], container: HTMLElement) {
  return async (): Promise<void> => {
    await act(async () => root.unmount())
    roots.splice(roots.indexOf(root), 1)
    container.remove()
  }
}
