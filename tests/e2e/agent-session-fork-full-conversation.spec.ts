/**
 * Forking an agent session with "Full conversation" must launch the real
 * resume argv in the new worktree — `--resume <id> --fork-session` — and must
 * not send the scrollback draft the other fork mode uses.
 *
 * The `--fork-session` half is load-bearing: without it the child would resume
 * the parent's session id, and two panes in different worktrees appending to
 * one Claude transcript is the bug this mode exists to avoid (the dedupe guard
 * in resume-sleeping-agent-session.ts is worktree-scoped and cannot see across
 * the boundary). Unit tests pin the argv builder; only this spec proves what
 * the app actually spawns.
 *
 * Run:
 *   pnpm exec electron-vite build --mode e2e
 *   # ELECTRON_RENDERER_URL must be unset, or the app loads the renderer from a
 *   # running dev server instead of the build under test.
 *   env -u ELECTRON_RENDERER_URL -u NODE_ENV_ELECTRON_VITE \
 *     SKIP_BUILD=1 pnpm exec playwright test tests/e2e/agent-session-fork-full-conversation.spec.ts \
 *     --config tests/playwright.config.ts --project electron-headless --workers=1
 */
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runProcess } from '@orca/process-host'
import type { Page } from '@stablyai/playwright-test'
import { test as base } from './desktop/electron-fixtures/orca-app'
import { expect } from '@stablyai/playwright-test'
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
import { waitForActivePanePtyId } from './terminal/input/terminal'
import {
  buildFakeAgentCommandOverride,
  FAKE_AGENT_WINDOWS_SHELL
} from './agents/session-fixtures/fake-agent-command-override'
import { makePaneKey } from '../../src/shared/workspace-layout/stable-pane-id'

const PROVIDER_SESSION_ID = '019fc155-00e1-7102-99a9-e7c72e532a8e'
const CODEX_SESSION_ID = '019fc155-00e1-7102-99a9-e7c72e532a8f'

const fakeCliDir = mkdtempSync(path.join(os.tmpdir(), 'orca-fork-cli-'))
const spawnLedgerPath = path.join(fakeCliDir, 'claude-spawn.jsonl')
const codexSpawnLedgerPath = path.join(fakeCliDir, 'codex-spawn.jsonl')
const fakeClaudeSource = `
const { appendFileSync } = require('node:fs')
if (process.argv[2] === '--version') {
  process.stdout.write('2.1.280 (Claude Code)\\n')
  process.exit(0)
}
appendFileSync(
  process.env.ORCA_E2E_CLAUDE_SPAWN_LEDGER,
  JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }) + '\\n'
)
process.stdout.write('FAKE_CLAUDE_READY\\n')
process.stdin.resume()
setInterval(() => {}, 60_000)
`

if (process.platform === 'win32') {
  writeFileSync(path.join(fakeCliDir, 'fake-claude.js'), fakeClaudeSource)
  writeFileSync(
    path.join(fakeCliDir, 'claude.cmd'),
    '@echo off\r\nnode "%~dp0\\fake-claude.js" %*\r\n'
  )
} else {
  const executable = path.join(fakeCliDir, 'claude')
  writeFileSync(executable, `#!/usr/bin/env node\n${fakeClaudeSource}`)
  chmodSync(executable, 0o755)
}

const fakeClaudeCommand = buildFakeAgentCommandOverride(
  path.join(fakeCliDir, process.platform === 'win32' ? 'claude.cmd' : 'claude')
)

const fakeCodexSource = `
const { appendFileSync } = require('node:fs')
const args = process.argv.slice(2)
if (args[0] === '--version') {
  process.stdout.write('codex-cli 0.159.3\\n')
  process.exit(0)
}
if (args[0] === 'fork' && args[1] === '--help') {
  process.stdout.write('Usage: codex fork [SESSION_ID]\\n')
  process.exit(0)
}
appendFileSync(
  process.env.ORCA_E2E_CODEX_SPAWN_LEDGER,
  JSON.stringify({ args, cwd: process.cwd(), codexHome: process.env.CODEX_HOME || null }) + '\\n'
)
process.stdout.write('FAKE_CODEX_READY\\n')
process.stdin.resume()
setInterval(() => {}, 60_000)
`

if (process.platform === 'win32') {
  writeFileSync(path.join(fakeCliDir, 'fake-codex.js'), fakeCodexSource)
  writeFileSync(
    path.join(fakeCliDir, 'codex.cmd'),
    '@echo off\r\nnode "%~dp0\\fake-codex.js" %*\r\n'
  )
} else {
  const executable = path.join(fakeCliDir, 'codex')
  writeFileSync(executable, `#!/usr/bin/env node\n${fakeCodexSource}`)
  chmodSync(executable, 0o755)
}

const fakeCodexCommand = buildFakeAgentCommandOverride(
  path.join(fakeCliDir, process.platform === 'win32' ? 'codex.cmd' : 'codex')
)

const test = base
test.use({
  launchEnv: {
    PATH: `${fakeCliDir}${path.delimiter}${process.env.PATH ?? ''}`,
    ORCA_E2E_CLAUDE_SPAWN_LEDGER: spawnLedgerPath,
    ORCA_E2E_CODEX_SPAWN_LEDGER: codexSpawnLedgerPath
  }
})

type SpawnEvent = { args: string[]; cwd: string }
type CodexSpawnEvent = SpawnEvent & { codexHome: string | null }

function readSpawnLedger(): SpawnEvent[] {
  if (!existsSync(spawnLedgerPath)) {
    return []
  }
  return readFileSync(spawnLedgerPath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as SpawnEvent)
}

function readCodexSpawnLedger(): CodexSpawnEvent[] {
  if (!existsSync(codexSpawnLedgerPath)) {
    return []
  }
  return readFileSync(codexSpawnLedgerPath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as CodexSpawnEvent)
}

/** Give the active pane the Claude identity and provider session a live hook
 *  report would have produced, so the fork sees a forkable conversation. */
async function seedClaudePaneSession(page: Page, worktreeId: string): Promise<void> {
  const pane = await page.evaluate(() => {
    const state = window.__store?.getState()
    const tabId = state?.activeTabId
    const manager = tabId ? window.__paneManagers?.get(tabId) : null
    const leafId = manager?.getActivePane?.()?.leafId ?? manager?.getPanes?.()[0]?.leafId ?? null
    if (!tabId || !leafId) {
      throw new Error('No active terminal pane to seed')
    }
    return { tabId, leafId }
  })
  const paneKey = makePaneKey(pane.tabId, pane.leafId)
  await page.evaluate(
    ({ paneKey, providerSessionId, tabId, worktreeId }) => {
      const state = window.__store?.getState()
      if (!state) {
        throw new Error('Renderer store unavailable')
      }
      const providerSession = { key: 'session_id' as const, id: providerSessionId }
      state.setAgentStatus(
        paneKey,
        { state: 'working', prompt: 'design the fork', agentType: 'claude' },
        'Claude',
        undefined,
        { tabId, worktreeId },
        { providerSession }
      )
    },
    { paneKey, providerSessionId: PROVIDER_SESSION_ID, tabId: pane.tabId, worktreeId }
  )
  await expect
    .poll(() =>
      page.evaluate(
        (key) => window.__store?.getState().agentStatusByPaneKey.get(key)?.providerSession?.id ?? null,
        paneKey
      )
    )
    .toBe(PROVIDER_SESSION_ID)
}

async function seedCodexPaneSession(page: Page, worktreeId: string): Promise<void> {
  const pane = await page.evaluate(() => {
    const state = window.__store?.getState()
    const tabId = state?.activeTabId
    const manager = tabId ? window.__paneManagers?.get(tabId) : null
    const leafId = manager?.getActivePane?.()?.leafId ?? manager?.getPanes?.()[0]?.leafId ?? null
    if (!tabId || !leafId) {
      throw new Error('No active Codex terminal pane to seed')
    }
    return { tabId, leafId }
  })
  const paneKey = makePaneKey(pane.tabId, pane.leafId)
  await page.evaluate(
    ({ paneKey, providerSessionId, tabId, worktreeId }) => {
      const state = window.__store?.getState()
      if (!state) {
        throw new Error('Renderer store unavailable')
      }
      state.setAgentStatus(
        paneKey,
        { state: 'working', prompt: 'design the Codex fork', agentType: 'codex' },
        'Codex',
        undefined,
        { tabId, worktreeId },
        { providerSession: { key: 'session_id', id: providerSessionId } }
      )
    },
    {
      paneKey,
      providerSessionId: CODEX_SESSION_ID,
      tabId: pane.tabId,
      worktreeId
    }
  )
}

async function rightClickActiveTerminal(page: Page): Promise<void> {
  const point = await page.evaluate(() => {
    const state = window.__store?.getState()
    const tabId = state?.activeTabId
    const manager = tabId ? window.__paneManagers?.get(tabId) : null
    const pane = manager?.getActivePane?.() ?? manager?.getPanes?.()[0] ?? null
    const surface =
      pane?.container.querySelector<HTMLElement>('.xterm-screen') ??
      pane?.container.querySelector<HTMLElement>('.xterm') ??
      pane?.container
    if (!pane || !surface) {
      throw new Error('No active terminal surface to right-click')
    }
    pane.terminal.clearSelection()
    const rect = surface.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) {
      throw new Error('Active terminal surface is not measurable')
    }
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })
  await page.mouse.click(point.x, point.y, { button: 'right' })
}

/** Read Git itself so the test catches branch reuse as well as a dropped name. */
async function git(cwd: string, ...args: string[]): Promise<string> {
  const result = await runProcess({ program: 'git', args, cwd, timeoutMs: 30_000 })
  expect(result.code, result.stderr).toBe(0)
  return result.stdout.trim()
}

test.afterAll(() => {
  rmSync(fakeCliDir, { force: true, recursive: true })
})

test.describe('forking an agent session with its full conversation', () => {
  test('spawns the forking resume argv on a new branch derived from the entered name', async ({
    orcaPage
  }, testInfo) => {
    // Why: a fork creates a worktree and launches an agent in it, each waited on via the spawn ledger.
    test.setTimeout(180_000)
    await waitForSessionReady(orcaPage)
    const worktreeId = await waitForActiveWorktree(orcaPage)
    const sourcePath = await orcaPage.evaluate(
      (id) => window.__store?.getState().getKnownWorktreeById(id)?.path,
      worktreeId
    )
    if (!sourcePath) {
      throw new Error('Source worktree path is unavailable')
    }
    const sourceBranch = await git(sourcePath, 'branch', '--show-current')
    const sourceHead = await git(sourcePath, 'rev-parse', 'HEAD')
    // An idle branch at the same commit is eligible for implicit reuse in normal creation.
    const takenBranch = 'fork-test/Try-Redis'
    await git(sourcePath, 'branch', '--no-track', takenBranch, sourceHead)
    await ensureTerminalVisible(orcaPage)
    await waitForActiveTerminalManager(orcaPage)
    const ptyId = await waitForActivePanePtyId(orcaPage)
    await orcaPage.evaluate(
      async ({ agentCommand, terminalWindowsShell }) => {
        await window.__store?.getState().updateSettingsOrThrow({
          agentCmdOverrides: { claude: agentCommand },
          terminalWindowsShell,
          disabledTuiAgents: [],
          experimentalForkWorkspaceName: true,
          branchPrefix: 'custom',
          branchPrefixCustom: 'fork-test'
        })
      },
      { agentCommand: fakeClaudeCommand, terminalWindowsShell: FAKE_AGENT_WINDOWS_SHELL }
    )
    // The dialog only opens for a pane with capturable scrollback, so give it some.
    await execInTerminal(orcaPage, ptyId, 'echo FORK_SOURCE_CONTEXT')
    await waitForTerminalOutput(orcaPage, 'FORK_SOURCE_CONTEXT')
    await seedClaudePaneSession(orcaPage, worktreeId)

    await rightClickActiveTerminal(orcaPage)
    await orcaPage.getByRole('menuitem', { name: /Fork Agent Session/ }).click()
    await expect(orcaPage.getByRole('dialog')).toBeVisible()

    const fullConversationCard = orcaPage.getByRole('radio', { name: /Full conversation/ })
    await expect(fullConversationCard).toBeEnabled()
    await expect(fullConversationCard).toHaveAttribute('aria-checked', 'true')

    const dialog = orcaPage.getByRole('dialog', { name: 'Fork Agent Session' })
    const nameField = dialog.getByRole('textbox', { name: 'Fork name (optional)' })
    await expect(nameField).toBeFocused()
    await testInfo.attach('fork-dialog-light', {
      body: await dialog.screenshot(),
      contentType: 'image/png'
    })
    await nameField.fill('Discard this name')
    await nameField.press('Escape')
    await expect(dialog).toBeHidden()
    // The source is a shell, not a live Claude process; re-seed before preparing the next fork.
    await seedClaudePaneSession(orcaPage, worktreeId)
    await rightClickActiveTerminal(orcaPage)
    await orcaPage.getByRole('menuitem', { name: /Fork Agent Session/ }).click()
    await expect(nameField).toHaveValue('')
    await expect(fullConversationCard).toHaveAttribute('aria-checked', 'true')
    await dialog.getByRole('radio', { name: /This workspace/ }).click()
    await expect(nameField).toBeHidden()
    await dialog.getByRole('radio', { name: /New workspace/ }).click()
    await nameField.fill('  Try Redis  ')
    await orcaPage.evaluate(async () => {
      await window.__store?.getState().updateSettingsOrThrow({ theme: 'dark' })
    })
    await expect(orcaPage.locator('html')).toHaveClass(/\bdark\b/)
    await testInfo.attach('fork-dialog-dark', {
      body: await dialog.screenshot(),
      contentType: 'image/png'
    })
    await nameField.press('Enter')

    const card = orcaPage
      .locator('[data-worktree-sidebar]')
      .getByRole('option')
      .filter({
        has: orcaPage.getByText('Try Redis', { exact: true })
      })
    await expect(card.getByText(`${takenBranch}-2`, { exact: true })).toBeVisible()
    await expect.poll(readSpawnLedger, { timeout: 120_000 }).toHaveLength(1)
    const [spawn] = readSpawnLedger()
    expect(spawn.args.slice(-3)).toEqual(['--resume', PROVIDER_SESSION_ID, '--fork-session'])
    expect(await git(spawn.cwd, 'branch', '--show-current')).toBe(`${takenBranch}-2`)
    expect(await git(spawn.cwd, 'rev-parse', 'HEAD')).toBe(sourceHead)
    expect(await git(sourcePath, 'branch', '--show-current')).toBe(sourceBranch)
    expect(await git(sourcePath, 'rev-parse', takenBranch)).toBe(sourceHead)

    // The forked worktree is its own directory, and the parent's pane is untouched.
    const forkWorktreeId = await orcaPage.evaluate(
      () => window.__store?.getState().activeWorktreeId
    )
    expect(forkWorktreeId).not.toBe(worktreeId)
    await expect(card).toHaveAttribute('data-worktree-id', forkWorktreeId ?? '')
  })

  test('spawns Codex fork in the new worktree with the source account home', async ({
    orcaPage
  }) => {
    // Why: a fork creates a worktree and launches an agent in it, each waited on via the spawn ledger.
    test.setTimeout(180_000)
    await waitForSessionReady(orcaPage)
    const sourceWorktreeId = await waitForActiveWorktree(orcaPage)
    await ensureTerminalVisible(orcaPage)
    await waitForActiveTerminalManager(orcaPage)
    await orcaPage.evaluate(
      async ({ agentCommand, terminalWindowsShell }) => {
        await window.__store?.getState().updateSettingsOrThrow({
          agentCmdOverrides: { codex: agentCommand },
          terminalWindowsShell,
          disabledTuiAgents: [],
          experimentalForkWorkspaceName: false
        })
      },
      { agentCommand: fakeCodexCommand, terminalWindowsShell: FAKE_AGENT_WINDOWS_SHELL }
    )
    await orcaPage.evaluate(
      ({ worktreeId, command }) => {
        const state = window.__store?.getState()
        if (!state) {
          throw new Error('Renderer store unavailable')
        }
        const tab = state.createTab(worktreeId, undefined, undefined, {
          activate: true,
          launchAgent: 'codex'
        })
        state.queueTabStartupCommand(tab.id, {
          command,
          launchAgent: 'codex',
          telemetry: {
            agent_kind: 'codex',
            launch_source: 'tab_bar_quick_launch',
            request_kind: 'new'
          }
        })
        state.setActiveTab(tab.id)
        state.setActiveTabType('terminal', worktreeId)
      },
      { worktreeId: sourceWorktreeId, command: fakeCodexCommand }
    )
    await waitForActiveTerminalManager(orcaPage)
    await waitForTerminalOutput(orcaPage, 'FAKE_CODEX_READY')
    const worktreeId = await waitForActiveWorktree(orcaPage)
    const sourcePath = await orcaPage.evaluate(
      (id) => window.__store?.getState().getKnownWorktreeById(id)?.path,
      worktreeId
    )
    await seedCodexPaneSession(orcaPage, worktreeId)
    await rightClickActiveTerminal(orcaPage)
    await orcaPage.getByRole('menuitem', { name: /Fork Agent Session/ }).click()
    await expect(orcaPage.getByRole('dialog')).toBeVisible()

    const fullConversationCard = orcaPage.getByRole('radio', { name: /Full conversation/ })
    await expect(fullConversationCard).not.toHaveAttribute('aria-disabled', 'true')
    await expect(orcaPage.getByRole('textbox', { name: 'Fork name (optional)' })).toBeHidden()
    await orcaPage.getByRole('button', { name: 'Create fork' }).click()

    await expect
      .poll(() => readCodexSpawnLedger().filter((entry) => entry.args.includes('fork')), {
        timeout: 120_000
      })
      .toHaveLength(1)
    const spawn = readCodexSpawnLedger().find((entry) => entry.args.includes('fork'))
    if (!spawn) {
      throw new Error('Codex fork spawn was not recorded')
    }
    expect(spawn.args.slice(spawn.args.indexOf('fork'))).toEqual(['fork', CODEX_SESSION_ID])
    // Hook-trust probes also run the fake binary, but in a scratch directory with a fake home.
    const sourceSpawn = readCodexSpawnLedger().find((entry) => entry.cwd === sourcePath)
    if (!sourceSpawn) {
      throw new Error('Source Codex spawn was not recorded')
    }
    expect(spawn.codexHome).toBe(sourceSpawn.codexHome)
    const forkWorktreePath = await orcaPage.evaluate(
      () =>
        window.__store
          ?.getState()
          .getKnownWorktreeById(window.__store?.getState().activeWorktreeId ?? '')?.path
    )
    expect(spawn.cwd).toBe(forkWorktreePath)
  })
})
