// @vitest-environment happy-dom
import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBrowserGuestPickerAuthority } from '../../preload/browser/element-grab/browser-guest-picker-authority'
import { executeGrabScript, requestGrabExecution } from './element-grab/grab-guest-execution'
import { GRAB_GUEST_ARM_SCRIPT } from './element-grab/grab-guest-script'
import { attachGrabExecutionTransport } from './element-grab/testing/grab-execution-transport-fixture'

const armedGuests: Electron.WebContents[] = []

afterEach(async () => {
  // An overlay left armed keeps its window listeners and would swallow the next test's click.
  await Promise.all(
    armedGuests.splice(0).map((guest) => executeGrabScript(guest, '', { clean: true }))
  )
  document.body.replaceChildren()
  window.getSelection()?.removeAllRanges()
  for (const host of document.querySelectorAll('#__orca-grab-host')) {
    host.remove()
  }
})

/** Arms the real guest script on a page holding a paragraph and an unrelated button. */
async function armGuestWithText() {
  document.body.innerHTML =
    '<p id="para">Hello <b>big</b> world</p><button id="other">Save</button>'
  HTMLElement.prototype.showPopover ??= () => {}
  HTMLElement.prototype.hidePopover ??= () => {}
  const paragraph = document.getElementById('para')
  const bold = paragraph?.querySelector('b')?.firstChild
  const tail = bold?.parentNode?.nextSibling
  if (!paragraph || !bold || !tail) {
    throw new Error('fixture page did not render')
  }
  const range = document.createRange()
  range.setStart(bold, 0)
  range.setEnd(tail, tail.textContent?.length ?? 0)
  window.getSelection()?.addRange(range)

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
  armedGuests.push(guest)

  /** Hovers `el` the way the overlay does. */
  const hover = (el: Element | null): void => {
    document.elementFromPoint = () => el
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 10, clientY: 10 }))
  }
  /** Clicks `el`, leaving its note open. */
  const pick = async (el: Element | null): Promise<void> => {
    document.elementFromPoint = () => el
    const picked = requestGrabExecution(guest, '', {
      selection: true,
      capturePick: 'held',
      overlayAction: { action: 'awaitClick' }
    })
    await vi.waitFor(() => {
      expect(
        document.querySelector('#__orca-grab-host')?.getAttribute('data-orca-grab-awaiting')
      ).toBe('1')
    })
    const click = new MouseEvent('click', { clientX: 10, clientY: 10, detail: 1 })
    Object.defineProperty(click, 'isTrusted', { configurable: true, value: true })
    window.dispatchEvent(click)
    const result = await picked
    const selectionId =
      typeof result === 'object' && result !== null && 'value' in result
        ? (result.value as { page: { selectionId: string } }).page.selectionId
        : ''
    await requestGrabExecution(guest, '', { pick: { selectionId, operation: 'present' } })
  }
  const extractHover = () =>
    requestGrabExecution(guest, '', {
      capturePick: 'hover',
      overlayAction: { action: 'extractHover' }
    })
  const readSelectedText = () =>
    requestGrabExecution(guest, '', { overlayAction: { action: 'readSelectedText' } })
  return {
    guest,
    paragraph,
    other: document.getElementById('other'),
    hover,
    pick,
    extractHover,
    readSelectedText
  }
}

describe('grab guest selected text', () => {
  it('records the selection when it lies inside the picked element', async () => {
    const { paragraph, hover, extractHover } = await armGuestWithText()
    hover(paragraph)

    await expect(extractHover()).resolves.toMatchObject({
      ok: true,
      value: { target: { selectedText: 'big world' } }
    })
  })

  it('ignores a selection elsewhere on the page', async () => {
    const { other, hover, extractHover } = await armGuestWithText()
    hover(other)

    await expect(extractHover()).resolves.toMatchObject({
      ok: true,
      value: { target: { selectedText: null } }
    })
  })

  it('reads the selection inside the picked element while its note is open', async () => {
    const { paragraph, pick, readSelectedText } = await armGuestWithText()
    await pick(paragraph)

    await expect(readSelectedText()).resolves.toMatchObject({ ok: true, value: 'big world' })
  })

  it('reads no selection when it lies outside the picked element', async () => {
    const { other, pick, readSelectedText } = await armGuestWithText()
    await pick(other)

    await expect(readSelectedText()).resolves.toMatchObject({ ok: true, value: null })
  })
})
