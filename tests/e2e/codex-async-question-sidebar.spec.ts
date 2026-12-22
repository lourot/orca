import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from './desktop/electron-fixtures/orca-app'
import { expect } from '@stablyai/playwright-test'
import { readHookEndpoint } from './fork-helpers/agent-hook-endpoint'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from './desktop/renderer-probes/store'
import {
  execInTerminal,
  waitForActiveTerminalManager,
  waitForTerminalOutput
} from './terminal/layout/terminal-pane-operations'
import { focusActiveTerminalInput, waitForActivePanePtyId } from './terminal/input/terminal'
import { waitForActivePaneHookDescriptor } from './terminal/input/terminal-active-pane'
import {
  buildShellCommandFromArgv,
  resolveStartupShell
} from '../../src/shared/agent-launch/startup/tui-agent-startup-shell'
import { resolveLocalWindowsAgentStartupShell } from '../../src/shared/shell/launch/windows-terminal-shell'

test('Codex async questions remain in the sidebar during work and clear on answer or skip', async ({
  orcaPage,
  electronApp
}, testInfo) => {
  await orcaPage.setViewportSize({ width: 1280, height: 800 })
  await waitForSessionReady(orcaPage)
  await waitForActiveWorktree(orcaPage)
  await ensureTerminalVisible(orcaPage)
  await waitForActiveTerminalManager(orcaPage, 30_000)
  const endpoint = await readHookEndpoint(electronApp)
  const descriptor = await waitForActivePaneHookDescriptor(orcaPage)
  await orcaPage.evaluate(() => {
    const state = window.__store?.getState()
    state?.setAgentActivityDisplayMode('full')
    if (state && !state.worktreeCardProperties.includes('inline-agents')) {
      state.setWorktreeCardProperties([...state.worktreeCardProperties, 'inline-agents'])
    }
  })
  const dir = mkdtempSync(join(tmpdir(), 'orca-codex-question-'))
  const script = join(dir, 'input.cjs')
  writeFileSync(
    script,
    `process.stdin.setRawMode(true)
process.stdin.resume()
process.stdin.on('data', chunk => {
  if (chunk.includes(3)) process.exit(0)
  if (chunk.includes(29)) process.stdout.write('QUESTION_SKIP_RECEIVED\\n')
})
process.stdout.write('QUESTION_INPUT_READY\\n')
`
  )
  const post = async (payload: Record<string, unknown>) => {
    const response = await fetch(`http://127.0.0.1:${endpoint.port}/hook/codex`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Orca-Agent-Hook-Token': endpoint.token },
      body: JSON.stringify({
        ...descriptor,
        tabId: descriptor.paneKey.split(':')[0],
        env: endpoint.env,
        version: endpoint.version,
        payload
      })
    })
    expect(response.status).toBe(204)
  }
  const sidebar = orcaPage.locator('[data-worktree-sidebar]')
  const waiting = sidebar.locator('[aria-label="Waiting for input"]')
  const working = sidebar.locator('[aria-label="Working"]')
  const question = { questions: [{ title: 'Which database?', options: ['SQLite', 'Postgres'] }] }
  const ask = {
    hook_event_name: 'PreToolUse',
    tool_name: 'request_user_input_async',
    tool_use_id: 'call-question',
    tool_input: question
  }
  try {
    const terminalWindowsShell = await orcaPage.evaluate(
      () => window.__store?.getState().settings?.terminalWindowsShell
    )
    const shell = resolveStartupShell(
      process.platform,
      resolveLocalWindowsAgentStartupShell({
        platform: process.platform,
        isRemote: false,
        terminalWindowsShell
      })
    )
    const ptyId = await waitForActivePanePtyId(orcaPage)
    await execInTerminal(
      orcaPage,
      ptyId,
      buildShellCommandFromArgv([process.execPath, script], shell)
    )
    await waitForTerminalOutput(orcaPage, 'QUESTION_INPUT_READY')
    await post({ hook_event_name: 'UserPromptSubmit', prompt: 'Prepare the database' })
    await expect(working.first()).toBeVisible()
    await post(ask)
    // Codex validates the call after PreToolUse; only an accepted one (PostToolUse) opens the question.
    await post({ ...ask, hook_event_name: 'PostToolUse', tool_response: '{"accepted":true}' })
    await expect(waiting.first()).toBeVisible()
    await post({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'pwd' } })
    await expect(waiting.first()).toBeVisible()
    await orcaPage.screenshot({ path: testInfo.outputPath('question-pending.png') })
    await post({
      hook_event_name: 'UserPromptSubmit',
      prompt: `<send_user_message_question_reply>${JSON.stringify([
        {
          answer: 'SQLite',
          questionItemId: JSON.stringify(['request_user_input_async', 'call-question', 0])
        }
      ])}</send_user_message_question_reply>`
    })
    await expect(waiting).toHaveCount(0)
    await expect(working.first()).toBeVisible()
    await orcaPage.screenshot({ path: testInfo.outputPath('question-answered.png') })
    await post({ ...ask, tool_use_id: 'call-skip' })
    await post({
      ...ask,
      tool_use_id: 'call-skip',
      hook_event_name: 'PostToolUse',
      tool_response: '{"accepted":true}'
    })
    await expect(waiting.first()).toBeVisible()
    await focusActiveTerminalInput(orcaPage)
    await orcaPage.keyboard.press('Control+]')
    await waitForTerminalOutput(orcaPage, 'QUESTION_SKIP_RECEIVED')
    await expect(waiting).toHaveCount(0)
    await expect(working.first()).toBeVisible()
    await orcaPage.screenshot({ path: testInfo.outputPath('question-skipped.png') })
    await post({ hook_event_name: 'Stop' })
    await expect(working).toHaveCount(0)
  } finally {
    await focusActiveTerminalInput(orcaPage)
    await orcaPage.keyboard.press('Control+c')
    rmSync(dir, { recursive: true, force: true })
  }
})
