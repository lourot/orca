// @vitest-environment happy-dom
import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBrowserGuestPickerAuthority } from '../../preload/browser/element-grab/browser-guest-picker-authority'
import { executeGrabScript, requestGrabExecution } from './element-grab/grab-guest-execution'
import { GRAB_GUEST_ARM_SCRIPT } from './element-grab/grab-guest-script'
import { attachGrabExecutionTransport } from './element-grab/testing/grab-execution-transport-fixture'

afterEach(() => {
  document.body.replaceChildren()
  for (const host of document.querySelectorAll('#__orca-grab-host')) {
    host.remove()
  }
})

describe('grab guest click', () => {
  it('picks the element under the pointer when no animation frame ran since arming', async () => {
    document.body.innerHTML = '<p id="para">Hello</p><button id="target">Save</button>'
    const target = document.getElementById('target')
    document.elementFromPoint = () => target
    HTMLElement.prototype.showPopover ??= () => {}
    HTMLElement.prototype.hidePopover ??= () => {}
    const authority = createBrowserGuestPickerAuthority(() => true)
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture implements the execution transport surface.
    const guest = attachGrabExecutionTransport(
      Object.assign(new EventEmitter(), {
        isDestroyed: () => false,
        executeJavaScript: async (code: string) =>
          new Function(code.trim().startsWith('(') ? `return ${code}` : code)()
      }),
      authority
    ) as unknown as Electron.WebContents
    await expect(
      executeGrabScript(guest, GRAB_GUEST_ARM_SCRIPT, { overlayControl: true })
    ).resolves.toBe(true)

    const selection = requestGrabExecution(guest, '', {
      selection: true,
      capturePick: 'held',
      overlayAction: { action: 'awaitClick' }
    })
    await vi.waitFor(() => {
      expect(
        document.querySelector('#__orca-grab-host')?.getAttribute('data-orca-grab-awaiting')
      ).toBe('1')
    })
    // A throttled guest never runs the hover frame, so the click alone must identify the element.
    const click = new MouseEvent('click', { clientX: 5, clientY: 5, detail: 1 })
    Object.defineProperty(click, 'isTrusted', { configurable: true, value: true })
    window.dispatchEvent(click)

    await expect(selection).resolves.toMatchObject({
      ok: true,
      value: { target: { tagName: 'button' } }
    })
    await expect(executeGrabScript(guest, '', { clean: true })).resolves.toBe(true)
  })
})
