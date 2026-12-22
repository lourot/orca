// The phone's text selection measures streamed page text on the browser host: words, drag ranges,
// stale documents and misses, without clicking the page or changing its own selection.

import { createServer, type Server } from 'node:http'
import type { Page } from '@stablyai/playwright-test'
import { expect } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import { getActiveWorktreeId, waitForActiveWorktree } from './desktop/renderer-probes/store'

type RuntimeResponse = {
  ok: boolean
  result?: unknown
  error?: unknown
}

function readProperty(value: unknown, key: string): unknown {
  return value !== null && typeof value === 'object' && key in value
    ? Object.getOwnPropertyDescriptor(value, key)?.value
    : undefined
}

function toRuntimeResponse(value: unknown): RuntimeResponse {
  return {
    ok: readProperty(value, 'ok') === true,
    result: readProperty(value, 'result'),
    error: readProperty(value, 'error')
  }
}

const PAGE_HTML = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Pointer input probe</title>
    <style>
      html, body { margin: 0; font: 16px/1.4 monospace; }
      #target { position: absolute; left: 40px; top: 40px; width: 240px; height: 60px; }
      #word { position: absolute; left: 40px; top: 140px; font-size: 24px; user-select: text; }
      #scroller { position: absolute; left: 40px; top: 220px; width: 300px; height: 160px; overflow: auto; }
      #scroller .filler { height: 4000px; }
    </style>
  </head>
  <body>
    <button id="target">target</button>
    <div id="word">alpha bravo charlie</div>
    <div id="scroller"><div class="filler"></div></div>
    <script>
      window.__events = []
      const record = (event) => {
        window.__events.push({
          type: event.type,
          detail: event.detail ?? 0,
          button: event.button ?? 0,
          x: Math.round(event.clientX ?? 0),
          y: Math.round(event.clientY ?? 0),
          t: Date.now()
        })
      }
      for (const name of ['click', 'dblclick', 'contextmenu', 'auxclick', 'mousedown', 'mouseup']) {
        document.addEventListener(name, record, true)
      }
      document.addEventListener('contextmenu', (event) => event.preventDefault())
    </script>
  </body>
</html>`

async function startProbeServer(): Promise<{ url: string; close: () => Promise<void> }> {
  const server: Server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end(PAGE_HTML)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') {
    throw new Error('Probe server did not bind a TCP port')
  }
  const url = `http://127.0.0.1:${address.port}/`
  return {
    url,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
  }
}

async function createBrowserTab(page: Page, worktreeId: string, url: string): Promise<string> {
  const pageId = await page.evaluate(
    ({ targetWorktreeId, targetUrl }) => {
      const created = window.__store?.getState().createBrowserTab(targetWorktreeId, targetUrl, {
        title: 'Pointer input probe',
        activate: true
      })
      return created?.activePageId ?? null
    },
    { targetWorktreeId: worktreeId, targetUrl: url }
  )
  if (!pageId) {
    throw new Error('Failed to create the probe browser page')
  }
  return pageId
}

async function rpc(
  page: Page,
  method: string,
  params: Record<string, unknown>
): Promise<RuntimeResponse> {
  return toRuntimeResponse(
    await page.evaluate(
      ({ targetMethod, targetParams }) =>
        window.api.runtime.call({ method: targetMethod, params: targetParams }),
      { targetMethod: method, targetParams: params }
    )
  )
}

async function expectOk(
  page: Page,
  method: string,
  params: Record<string, unknown>
): Promise<unknown> {
  const response = await rpc(page, method, params)
  expect(response, `${method} failed: ${JSON.stringify(response.error)}`).toMatchObject({
    ok: true
  })
  return response.result
}

async function evaluateInPage(page: Page, pageId: string, expression: string): Promise<unknown> {
  const result = await expectOk(page, 'browser.eval', { page: pageId, expression })
  return readProperty(result, 'result')
}

test('measures a phone selection without clicking or changing desktop selection', async ({
  orcaPage
}) => {
  const server = await startProbeServer()
  try {
    await waitForActiveWorktree(orcaPage)
    const worktreeId = await getActiveWorktreeId(orcaPage)
    if (!worktreeId) {
      throw new Error('Missing test workspace')
    }
    const pageId = await createBrowserTab(orcaPage, worktreeId, server.url)
    await expect
      .poll(() => evaluateInPage(orcaPage, pageId, 'document.title'), { timeout: 20000 })
      .toBe('Pointer input probe')
    const target = { page: pageId, worktree: `id:${worktreeId}`, expectUrl: server.url }
    const select = (query: Record<string, unknown>) =>
      expectOk(orcaPage, 'browser.textSelection', { ...target, ...query })
    const word = await select({ kind: 'word', point: { x: 155, y: 155 } })
    expect(word).toMatchObject({ kind: 'hit', text: 'bravo' })
    const range = { kind: 'range', documentTime: readProperty(word, 'documentTime') }
    const left = await select({
      ...range,
      fixed: readProperty(word, 'end'),
      moving: { x: 41, y: 155 }
    })
    expect(left).toMatchObject({ text: 'alpha bravo', movingEdge: 'start' })
    const all = await select({
      ...range,
      fixed: readProperty(left, 'start'),
      moving: { x: 312, y: 155 }
    })
    expect(all).toMatchObject({ text: 'alpha bravo charlie', movingEdge: 'end' })
    expect(
      await select({ ...range, fixed: readProperty(word, 'end'), moving: { x: 312, y: 155 } })
    ).toMatchObject({ text: ' charlie', movingEdge: 'end' })
    expect(
      await select({
        ...range,
        documentTime: 1,
        fixed: readProperty(word, 'start'),
        moving: { x: 312, y: 155 }
      })
    ).toEqual({ kind: 'stale' })
    expect(
      await select({
        ...range,
        kind: 'step',
        fixed: readProperty(word, 'start'),
        moving: readProperty(word, 'end'),
        direction: -1
      })
    ).toMatchObject({ text: 'brav' })
    expect(
      (
        await rpc(orcaPage, 'browser.textSelection', {
          ...target,
          kind: 'word',
          point: { x: 1, y: 1 },
          expression: '1'
        })
      ).ok
    ).toBe(false)
    await evaluateInPage(
      orcaPage,
      pageId,
      `document.querySelector('#word').innerHTML = '<a href="#link">al<b>ph</b>a</a><span hidden>secret</span><br>bravo';true`
    )
    const link = await select({ kind: 'word', point: { x: 79, y: 155 } })
    expect(link).toMatchObject({ text: 'alpha' })
    expect(
      await select({ ...range, fixed: readProperty(link, 'start'), moving: { x: 111, y: 188 } })
    ).toMatchObject({ text: 'alpha\nbravo' })
    expect(await select({ kind: 'word', point: { x: 12, y: 120 } })).toEqual({ kind: 'miss' })
    expect(
      await evaluateInPage(
        orcaPage,
        pageId,
        'window.__events.length === 0 && !window.getSelection().toString()'
      )
    ).toBe('true')
  } finally {
    await server.close()
  }
})
