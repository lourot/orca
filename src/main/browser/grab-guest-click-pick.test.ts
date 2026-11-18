import { afterEach, describe, expect, it } from 'vitest'
import { buildGuestOverlayScript } from './grab-guest-script'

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
    window.eval(buildGuestOverlayScript('arm'))
    const grab: { host: { dispatchEvent: (event: unknown) => void } } =
      Object.getOwnPropertyDescriptor(window, '__orcaGrab')?.value
    const target = document.getElementById('target')
    document.elementFromPoint = () => target
    const selection: Promise<{ target: { tagName: string } }> = window.eval(
      buildGuestOverlayScript('awaitClick')
    )

    // A throttled guest never runs the hover frame, so the click alone must identify the element.
    grab.host.dispatchEvent(new window.MouseEvent('click', { clientX: 5, clientY: 5 }))

    await expect(selection).resolves.toMatchObject({ target: { tagName: 'button' } })
  })
})
