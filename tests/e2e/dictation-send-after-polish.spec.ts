import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test, expect } from './helpers/orca-app'
import {
  waitForActiveWorktree,
  waitForSessionReady,
  getAllWorktreeIds,
  switchToWorktree
} from './helpers/store'
import { focusActiveTerminalInput } from './helpers/terminal'
import { buildFakeAgentCommandOverride } from './helpers/fake-agent-command-override'
import { RuntimeClient } from '../../src/cli/runtime-client'

test.use({
  orcaAppExtraArgs: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
})

test('sends polished dictation once after pointer, tab and workspace navigation', async ({
  electronApp,
  orcaPage
}, testInfo) => {
  test.setTimeout(120_000)
  const fixture = mkdtempSync(path.join(tmpdir(), 'orca-dictation-send-'))
  const reportPath = path.join(fixture, 'received.json')
  const scriptPath = path.join(fixture, 'codex.cjs')
  const executablePath = path.join(fixture, process.platform === 'win32' ? 'codex.cmd' : 'codex')
  writeFileSync(
    scriptPath,
    `
const fs = require('node:fs')
const report = process.env.ORCA_DICTATION_REPORT
let input = '', inside = false, draft = '', submissions = []
process.stdin.setRawMode(true)
process.stdin.resume()
const esc = String.fromCharCode(27)
process.stdout.write(esc + '[?1003h' + esc + '[?1006h' + esc + '[?1004h')
process.stdout.write('\\x1b[?2004h\\x1b]0;Codex Ready\\x07OpenAI Codex\\r\\n> ')
process.stdin.on('data', chunk => {
  input += chunk.toString()
  while (input.length) {
    if (input.startsWith(esc + '[I') || input.startsWith(esc + '[O')) { input = input.slice(3); continue }
    if (input.startsWith(esc + '[<')) {
      const end = input.slice(3).search(/[mM]/)
      if (end < 0) break
      input = input.slice(end + 4); continue
    }
    if ('\\x1b[200~'.startsWith(input) || '\\x1b[201~'.startsWith(input)) break
    if (input.startsWith('\\x1b[200~')) { inside = true; input = input.slice(6); continue }
    if (input.startsWith('\\x1b[201~')) { inside = false; input = input.slice(6); continue }
    const char = input[0]; input = input.slice(1)
    if (char === '\\r' && !inside) {
      submissions.push(draft); draft = ''
      fs.writeFileSync(report, JSON.stringify(submissions))
      process.stdout.write('\\r\\nSubmitted\\r\\n> ')
    } else { draft += char }
  }
})
`
  )
  writeFileSync(
    executablePath,
    process.platform === 'win32'
      ? `@echo off\r\n"${process.execPath}" "${scriptPath}" %*\r\n`
      : `#!/usr/bin/env sh\n"${process.execPath}" "${scriptPath}" "$@"\n`
  )
  if (process.platform !== 'win32') {
    chmodSync(executablePath, 0o755)
  }
  let handle: string | null = null
  let client: RuntimeClient | null = null
  try {
    await waitForSessionReady(orcaPage)
    await orcaPage.setViewportSize({ width: 1280, height: 800 })
    const worktreeId = await waitForActiveWorktree(orcaPage)
    const otherTabId = await orcaPage.evaluate(() => {
      const state = window.__store?.getState()
      if (!state?.activeWorktreeId) {
        throw new Error('Active workspace missing')
      }
      return state.unifiedTabsByWorktree[state.activeWorktreeId]?.find(
        (tab) => tab.contentType === 'terminal' && tab.entityId === state.activeTabId
      )?.id
    })
    if (!otherTabId) {
      throw new Error('Initial terminal tab missing')
    }
    const other = (await getAllWorktreeIds(orcaPage)).find((id) => id !== worktreeId)
    if (!other) {
      throw new Error('Secondary workspace missing')
    }
    const userData = await electronApp.evaluate(({ app }) => app.getPath('userData'))
    client = new RuntimeClient(userData, 30_000, null, null)
    const created = await client.call<{
      terminal: { handle: string; tabId: string; ptyId: string | null }
    }>('terminal.create', {
      worktree: `id:${worktreeId}`,
      command: buildFakeAgentCommandOverride(executablePath),
      launchAgent: 'codex',
      env: { ORCA_DICTATION_REPORT: reportPath },
      title: 'Codex Ready'
    })
    handle = created.result.terminal.handle
    const { tabId, ptyId } = created.result.terminal
    if (!ptyId) {
      throw new Error('Fake agent PTY missing')
    }
    await expect
      .poll(() =>
        orcaPage.evaluate(
          ({ tabId, worktreeId }) => {
            const store = window.__store
            if (!store) {
              return null
            }
            store.getState().setActiveWorktree(worktreeId)
            store.getState().setActiveTab(tabId)
            store.getState().setActiveTabType('terminal', worktreeId)
            const state = store.getState()
            const layout = state.terminalLayoutsByTabId[tabId]
            const leafId = layout?.activeLeafId
            const pane = window.__paneManagers?.get(tabId)?.getActivePane()
            let promptReady = false
            const buffer = pane?.terminal.buffer.active
            if (buffer) {
              for (let row = Math.max(0, buffer.length - 80); row < buffer.length; row++) {
                if (buffer.getLine(row)?.translateToString(true).includes('OpenAI Codex')) {
                  promptReady = true
                  break
                }
              }
            }
            return {
              tabId: state.activeTabId,
              ptyId: leafId ? layout.ptyIdsByLeafId?.[leafId] : null,
              attached: Boolean(pane && pane.leafId === leafId),
              promptReady
            }
          },
          { tabId, worktreeId }
        )
      )
      .toEqual({ tabId, ptyId, attached: true, promptReady: true })
    const runtimeClient = client
    const terminalHandle = handle
    await expect
      .poll(async () => {
        const result = await runtimeClient.call<{ agentStatus: { isRunningAgent: boolean } }>(
          'terminal.agentStatus',
          { terminal: terminalHandle }
        )
        return result.result.agentStatus.isRunningAgent
      })
      .toBe(true)

    await electronApp.evaluate(({ ipcMain }) => {
      for (const name of [
        'speech:startDictation',
        'speech:stopDictation',
        'speech:feedAudio',
        'speech:cleanupTranscript'
      ]) {
        ipcMain.removeHandler(name)
      }
      ipcMain.handle('speech:startDictation', () => undefined)
      ipcMain.handle('speech:feedAudio', () => undefined)
      ipcMain.handle('speech:stopDictation', (event, sessionId: string) => {
        event.sender.send('speech:final', { sessionId, text: 'raw dictated words' })
        event.sender.send('speech:stopped', { sessionId })
      })
      ipcMain.handle(
        'speech:cleanupTranscript',
        () =>
          new Promise((resolve) => {
            ipcMain.once('e2e:releasePolish', () =>
              resolve({ ok: true, text: 'Complete polished message' })
            )
          })
      )
    })
    await orcaPage.evaluate(async () => {
      const state = window.__store?.getState()
      if (!state?.settings?.voice) {
        throw new Error('Voice settings missing')
      }
      await state.updateSettings({
        voice: {
          ...state.settings.voice,
          enabled: true,
          sttModel: 'whisper-tiny',
          dictationMode: 'toggle',
          transcriptCleanupEnabled: true,
          markDictatedTextForAgents: false
        }
      })
    })
    await focusActiveTerminalInput(orcaPage)
    // Voice enabling lazy-loads the controller; start is idempotent until it has mounted.
    await expect
      .poll(() =>
        orcaPage.evaluate(() => {
          const state = window.__store?.getState().dictationState
          if (state === 'idle') {
            document.dispatchEvent(new CustomEvent('dictation:control', { detail: 'start' }))
          }
          return state
        })
      )
      .toBe('listening')
    await expect(orcaPage.getByRole('button', { name: 'Stop dictation' })).toBeVisible()
    await orcaPage.evaluate(() =>
      document.dispatchEvent(new CustomEvent('dictation:control', { detail: 'stop' }))
    )
    const send = orcaPage.getByRole('button', { name: 'Send when ready' })
    await expect(send).toBeVisible({ timeout: 15_000 })
    await orcaPage.screenshot({ path: testInfo.outputPath('polishing-default.png') })
    await focusActiveTerminalInput(orcaPage)
    await orcaPage.keyboard.press('Enter')
    await expect(orcaPage.getByRole('button', { name: 'Undo send' })).toBeVisible()
    await orcaPage.getByRole('button', { name: 'Undo send' }).click()
    await expect(send).toBeVisible()
    await send.click()
    await expect(orcaPage.getByRole('button', { name: 'Undo send' })).toBeVisible()
    await orcaPage.screenshot({ path: testInfo.outputPath('polishing-armed.png') })
    await expect
      .poll(() =>
        orcaPage.evaluate(() => {
          const tab = window.__store?.getState().activeTabId
          return tab
            ? window.__paneManagers?.get(tab)?.getActivePane()?.terminal.modes.mouseTrackingMode
            : null
        })
      )
      .toBe('any')
    await orcaPage.locator('.xterm-screen').filter({ visible: true }).hover()
    await expect(orcaPage.getByRole('button', { name: 'Undo send' })).toBeVisible()
    await orcaPage.locator(`[data-tab-id="${otherTabId}"]`).filter({ visible: true }).click()
    await expect(orcaPage.getByRole('button', { name: 'Undo send' })).toBeVisible()
    await switchToWorktree(orcaPage, other)
    await electronApp.evaluate(({ ipcMain }) => {
      ipcMain.emit('e2e:releasePolish')
    })
    await expect
      .poll(() => {
        try {
          return JSON.parse(readFileSync(reportPath, 'utf8'))
        } catch {
          return []
        }
      })
      .toEqual(['Complete polished message'])
    await expect(orcaPage.getByTestId('dictation-indicator')).toHaveCount(0)
    expect(await orcaPage.evaluate(() => window.__store?.getState().activeWorktreeId)).toBe(other)
    await switchToWorktree(orcaPage, worktreeId)
    await expect
      .poll(() => JSON.parse(readFileSync(reportPath, 'utf8')))
      .toEqual(['Complete polished message'])
  } finally {
    if (client && handle) {
      await client.call('terminal.close', { terminal: handle }).catch(() => undefined)
    }
    rmSync(fixture, { recursive: true, force: true })
  }
})
