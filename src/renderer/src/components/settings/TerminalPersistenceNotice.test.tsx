// @vitest-environment happy-dom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TerminalPersistenceNotice } from './TerminalPersistenceNotice'

let container: HTMLDivElement
let root: Root

function stubPersistence(persistent: boolean, canRestartDaemon: boolean): void {
  Object.assign(window, {
    api: {
      pty: {
        management: {
          freshTerminalPersistence: vi.fn(async () => ({ persistent, canRestartDaemon }))
        }
      }
    }
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  Reflect.deleteProperty(window, 'api')
})

it('names the remedy that can work, and clears after a daemon restart repairs it', async () => {
  stubPersistence(false, false)
  await act(async () => {
    root.render(<TerminalPersistenceNotice refreshRevision={0} />)
  })
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Restart Orca')

  stubPersistence(false, true)
  await act(async () => {
    root.render(<TerminalPersistenceNotice refreshRevision={1} />)
  })
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Manage Sessions')

  stubPersistence(true, true)
  await act(async () => {
    root.render(<TerminalPersistenceNotice refreshRevision={2} />)
  })
  expect(container.querySelector('[role="alert"]')).toBeNull()
})
