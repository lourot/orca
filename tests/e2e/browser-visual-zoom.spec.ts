import { createServer } from 'node:http'
import type { ElectronApplication, Page } from '@stablyai/playwright-test'
import { expect } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import { createBrowserSplit, guestModifier } from './fork-helpers/browser-split-fixture'
import { ensureTerminalVisible, waitForActiveWorktree } from './desktop/renderer-probes/store'

const HTML = `<!doctype html><html><head><title>Visual zoom probe</title>
<style>body{margin:0;min-height:2400px;background:linear-gradient(90deg,#234,#def)}
button{position:absolute;left:80px;top:80px;width:120px;height:80px}</style></head>
<body><button onclick="window.probeClicks++">Target</button>
<iframe title="Embedded content" srcdoc="Embedded frame" style="position:absolute;left:90px;top:90px;width:40px;height:40px;border:0"></iframe>
<script>window.probeClicks=0</script></body></html>`

/** Read the guest's layout, independently of the transformed host surface. */
async function guestNumber(
  app: ElectronApplication,
  id: number,
  expression: string
): Promise<number> {
  return app.evaluate(
    async ({ webContents }, args) => {
      const guest = webContents.fromId(args.id)
      if (!guest) {
        throw new Error('Guest unavailable')
      }
      const value: unknown = await guest.executeJavaScript(args.expression)
      if (typeof value !== 'number') {
        throw new Error('Expected a numeric guest measurement')
      }
      return value
    },
    { id, expression }
  )
}

/** Dispatch actual Electron wheel input; page-script events are deliberately untrusted. */
async function wheel(
  app: ElectronApplication,
  id: number,
  ctrl: boolean,
  deltaY: number
): Promise<void> {
  await app.evaluate(
    ({ webContents }, args) => {
      const guest = webContents.fromId(args.id)
      if (!guest) {
        throw new Error('Guest unavailable')
      }
      guest.sendInputEvent({
        type: 'mouseWheel',
        x: 140,
        y: 150,
        deltaX: 0,
        deltaY: args.deltaY,
        modifiers: args.ctrl ? ['control'] : [],
        canScroll: true
      })
    },
    { id, ctrl, deltaY }
  )
}

/** Chromium synthesizes trackpad pinch through the embedder compositor. */
async function pinch(app: ElectronApplication, id: number, x: number, y: number): Promise<void> {
  await app.evaluate(
    async ({ webContents }, input) => {
      const guest = webContents.fromId(input.id)
      if (!guest) {
        throw new Error('Pinch guest unavailable')
      }
      const host = guest.hostWebContents
      if (!host) {
        throw new Error('Pinch host unavailable')
      }
      const attached = host.debugger.isAttached()
      if (!attached) {
        host.debugger.attach('1.3')
      }
      try {
        await host.debugger.sendCommand('Input.synthesizePinchGesture', {
          x: input.x,
          y: input.y,
          scaleFactor: 2,
          gestureSourceType: 'mouse'
        })
      } finally {
        if (!attached) {
          host.debugger.detach()
        }
      }
    },
    { id, x, y }
  )
}

/** Use the existing page shortcut path rather than directly resetting visual state. */
async function reset(page: Page, id: string): Promise<void> {
  await page.evaluate(
    async ({ pageId, modifier }) => {
      const view = document.querySelector<Electron.WebviewTag>(
        `[data-browser-page-viewport-id="${pageId}"] webview`
      )
      if (!view) {
        throw new Error('Browser surface unavailable')
      }
      view.focus()
      await view.sendInputEvent({ type: 'keyDown', keyCode: '0', modifiers: [modifier] })
      await view.sendInputEvent({ type: 'keyUp', keyCode: '0', modifiers: [modifier] })
    },
    { pageId: id, modifier: guestModifier }
  )
}

/** Tools fold into the page menu in narrow split panes. */
async function openTool(page: Page, workspaceId: string, label: string): Promise<void> {
  const chrome = page.locator(`[data-browser-overlay-tab-id="${workspaceId}"]`)
  const button = chrome.getByRole('button', { name: label, exact: true })
  if (await button.isVisible()) {
    await button.click()
  } else {
    await chrome.getByTitle('Browser menu', { exact: true }).click()
    await page.getByRole('menuitemcheckbox', { name: label }).click()
  }
}

test('magnifies one browser pane without reflow, preserves clicks, and resets on disable and navigation', async ({
  orcaPage,
  electronApp
}, testInfo) => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' })
    response.end(HTML)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Probe server unavailable')
  }
  const url = `http://127.0.0.1:${address.port}`
  try {
    await waitForActiveWorktree(orcaPage)
    await ensureTerminalVisible(orcaPage)
    const split = await createBrowserSplit(orcaPage, { first: url, second: `${url}/sibling` })
    const surface = orcaPage.locator(
      `[data-browser-page-viewport-id="${split.firstBrowserPageId}"] webview`
    )
    const sibling = orcaPage.locator(
      `[data-browser-page-viewport-id="${split.secondBrowserPageId}"] webview`
    )
    await expect(surface).toBeVisible()
    await expect(sibling).toBeVisible()
    const guestId = await surface.evaluate((view: Electron.WebviewTag) => view.getWebContentsId())
    await expect
      .poll(() => guestNumber(electronApp, guestId, 'Number(document.readyState === "complete")'))
      .toBe(1)
    const width = await surface.evaluate((view) => view.getBoundingClientRect().width)
    const siblingWidth = await sibling.evaluate((view) => view.getBoundingClientRect().width)
    const layoutWidth = await guestNumber(electronApp, guestId, 'innerWidth')
    const hostScale = await orcaPage.evaluate(() => visualViewport?.scale)

    await wheel(electronApp, guestId, true, 70)
    expect(await surface.evaluate((view) => view.getBoundingClientRect().width)).toBeCloseTo(width)
    await reset(orcaPage, split.firstBrowserPageId)
    await expect.poll(() => guestNumber(electronApp, guestId, 'innerWidth')).toBe(layoutWidth)

    await orcaPage.evaluate(() =>
      window.__store?.getState().updateSettings({ experimentalBrowserVisualZoom: true })
    )
    const pinchPoint = await surface.evaluate((view) => {
      const rect = view.getBoundingClientRect()
      return { x: rect.left + 110, y: rect.top + 110 }
    })
    await pinch(electronApp, guestId, pinchPoint.x, pinchPoint.y)
    await expect
      .poll(() => surface.evaluate((view) => view.getBoundingClientRect().width))
      .toBeGreaterThan(width * 1.8)
    expect(await guestNumber(electronApp, guestId, 'innerWidth')).toBe(layoutWidth)
    expect(
      await guestNumber(
        electronApp,
        guestId,
        'document.querySelector("button").getBoundingClientRect().width'
      )
    ).toBe(120)
    expect(await sibling.evaluate((view) => view.getBoundingClientRect().width)).toBeCloseTo(
      siblingWidth
    )
    expect(await orcaPage.evaluate(() => visualViewport?.scale)).toBe(hostScale)
    expect(
      await orcaPage.evaluate(
        (id) => window.api.browser.getPageSiteDisplay({ browserPageId: id }),
        split.firstBrowserPageId
      )
    ).toMatchObject({ siteHasZoom: false })

    await orcaPage.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    )
    const target = await surface.evaluate((view: Electron.WebviewTag) => {
      const rect = view.getBoundingClientRect()
      return {
        x: rect.left + (140 * rect.width) / view.offsetWidth,
        y: rect.top + (120 * rect.height) / view.offsetHeight
      }
    })
    await orcaPage.mouse.click(target.x, target.y)
    await expect.poll(() => guestNumber(electronApp, guestId, 'window.probeClicks')).toBe(1)
    await orcaPage.screenshot({ path: testInfo.outputPath('magnified.png') })

    const top = await surface.evaluate((view) => view.getBoundingClientRect().top)
    await wheel(electronApp, guestId, false, -60)
    await expect
      .poll(() => surface.evaluate((view) => view.getBoundingClientRect().top))
      .toBeLessThan(top)
    await reset(orcaPage, split.firstBrowserPageId)
    await expect
      .poll(() => surface.evaluate((view) => view.getBoundingClientRect().width))
      .toBeCloseTo(width)

    await wheel(electronApp, guestId, true, 70)
    await expect
      .poll(() => surface.evaluate((view) => view.getBoundingClientRect().width))
      .toBeGreaterThan(width * 1.8)
    await electronApp.evaluate(({ ipcMain, nativeImage }) => {
      // Capture the real composed result at the delivery boundary, preserving the user's clipboard.
      ipcMain.removeHandler('clipboard:writeImage')
      ipcMain.handle('clipboard:writeImage', (_event, data: unknown) => {
        if (typeof data === 'string') {
          Object.defineProperty(process, 'zoomMarkupWidth', {
            configurable: true,
            value: nativeImage.createFromDataURL(data).getSize().width
          })
        }
      })
    })
    await openTool(orcaPage, split.firstBrowserTabId, 'Draw on screenshot')
    const markup = orcaPage.locator('[data-orca-markup-overlay]')
    await expect(markup).toBeVisible()
    await expect
      .poll(() => surface.evaluate((view) => view.getBoundingClientRect().width))
      .toBeCloseTo(width)
    const box = await markup.boundingBox()
    if (!box) {
      throw new Error('Markup surface unavailable')
    }
    await orcaPage.mouse.move(box.x + 100, box.y + 100)
    await orcaPage.mouse.down()
    await orcaPage.mouse.move(box.x + 160, box.y + 140, { steps: 4 })
    await orcaPage.mouse.up()
    await orcaPage.getByRole('button', { name: 'Copy markup', exact: true }).click()
    const outputScale = await orcaPage.evaluate(() => devicePixelRatio)
    await expect
      .poll(async () => {
        const outputWidth = await electronApp.evaluate(() => {
          const value: unknown = Object.getOwnPropertyDescriptor(process, 'zoomMarkupWidth')?.value
          return typeof value === 'number' ? value : null
        })
        // Native raster sizes round fractional pane bounds to whole device pixels.
        return outputWidth === null
          ? Infinity
          : Math.abs(outputWidth - Math.round(width * outputScale))
      })
      .toBeLessThanOrEqual(1)

    await wheel(electronApp, guestId, true, 70)
    await expect
      .poll(() => surface.evaluate((view) => view.getBoundingClientRect().width))
      .toBeGreaterThan(width * 1.8)
    await orcaPage.evaluate(() =>
      window.__store?.getState().updateSettings({ experimentalBrowserVisualZoom: false })
    )
    await expect
      .poll(() => surface.evaluate((view) => view.getBoundingClientRect().width))
      .toBeCloseTo(width)

    await orcaPage.evaluate(() =>
      window.__store?.getState().updateSettings({ experimentalBrowserVisualZoom: true })
    )
    await wheel(electronApp, guestId, true, 70)
    await expect
      .poll(() => surface.evaluate((view) => view.getBoundingClientRect().width))
      .toBeGreaterThan(width * 1.8)
    await surface.evaluate((view: Electron.WebviewTag, next) => view.loadURL(next), `${url}/next`)
    await expect
      .poll(() => surface.evaluate((view) => view.getBoundingClientRect().width))
      .toBeCloseTo(width)
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
