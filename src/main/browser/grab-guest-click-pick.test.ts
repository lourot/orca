import { afterEach, describe, expect, it } from 'vitest'
import { buildGuestOverlayScript } from './element-grab/grab-guest-script'

const guestAborts: (() => Promise<void>)[] = []

afterEach(async () => {
  await Promise.all(guestAborts.splice(0).map((abort) => abort()))
})

describe('grab guest click', () => {
  it('picks the element under the pointer when no animation frame ran since arming', async () => {
    const { Window } = await import('happy-dom')
    const window = new Window()
    guestAborts.push(() => window.happyDOM.abort())
    const document = window.document
    document.body.innerHTML = '<p id="para">Hello</p><button id="target">Save</button>'
    // happy-dom has no Popover API; the outline's top-layer placement is checked in Chromium.
    for (const method of ['showPopover', 'hidePopover']) {
      Object.defineProperty(window.HTMLElement.prototype, method, {
        value: () => {},
        configurable: true
      })
    }
    window.eval(buildGuestOverlayScript('arm'))
    const grab: { onPick: (event: unknown) => void } = Object.getOwnPropertyDescriptor(
      window,
      '__orcaGrab'
    )?.value
    const target = document.getElementById('target')
    document.elementFromPoint = () => target
    const selection: Promise<{ target: { tagName: string } }> = window.eval(
      buildGuestOverlayScript('awaitClick')
    )

    // A throttled guest never runs the hover frame, so the click alone must identify the element.
    grab.onPick({ type: 'click', clientX: 5, clientY: 5 })

    await expect(selection).resolves.toMatchObject({ target: { tagName: 'button' } })
  })
})
