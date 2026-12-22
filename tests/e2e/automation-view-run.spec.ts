import { test } from './desktop/electron-fixtures/orca-app'
import { expect } from '@stablyai/playwright-test'
import {
  getAllWorktreeIds,
  switchToWorktree,
  waitForActiveWorktree,
  waitForSessionReady
} from './desktop/renderer-probes/store'

test('opens a session directly from a paused automation row', async ({ orcaPage }, testInfo) => {
  await waitForSessionReady(orcaPage)
  const workspaceId = await waitForActiveWorktree(orcaPage)
  const automationId = await orcaPage.evaluate(async (workspaceId) => {
    const state = window.__store?.getState()
    if (!state) {
      throw new Error('Store unavailable')
    }
    // Exercise real dispatch with an idle stand-in, without invoking an external agent.
    await state.updateSettings({
      agentDefaultSurface: 'terminal',
      nativeChatProviders: { codex: false },
      disabledTuiAgents: [],
      agentCmdOverrides: { codex: 'node -e "setInterval(() => {}, 60000)" --' }
    })
    const response = await window.api.runtime.call({
      method: 'automation.create',
      params: {
        name: 'Synthetic session shortcut',
        prompt: 'Synthetic session',
        agentId: 'codex',
        workspace: `id:${workspaceId}`,
        workspaceMode: 'existing',
        keepSessionOpen: true,
        setupDecision: 'skip',
        timezone: 'UTC',
        rrule: 'FREQ=DAILY;BYHOUR=9;BYMINUTE=0',
        dtstart: Date.now(),
        enabled: false
      }
    })
    if (!response.ok) {
      throw new Error(response.error.message)
    }
    const result = response.result
    if (
      typeof result !== 'object' ||
      result === null ||
      !('automation' in result) ||
      typeof result.automation !== 'object' ||
      result.automation === null ||
      !('id' in result.automation) ||
      typeof result.automation.id !== 'string'
    ) {
      throw new Error('Automation create returned no ID')
    }
    const run = await window.api.runtime.call({
      method: 'automation.runNow',
      params: { id: result.automation.id }
    })
    if (!run.ok) {
      throw new Error(run.error.message)
    }
    return result.automation.id
  }, workspaceId)

  const otherWorkspace = (await getAllWorktreeIds(orcaPage)).find((id) => id !== workspaceId)
  if (!otherWorkspace) {
    throw new Error('Seeded secondary workspace missing')
  }
  await switchToWorktree(orcaPage, otherWorkspace)
  await orcaPage.evaluate(() => window.__store?.getState().openAutomationsPage())

  const row = orcaPage.locator('[data-automation-row-id]').filter({
    has: orcaPage.getByText('Synthetic session shortcut', { exact: true })
  })
  await expect(row).toBeVisible()
  const shortcut = row.getByRole('button', { name: 'View run', exact: true })
  await expect(shortcut).toBeVisible({ timeout: 45_000 })
  await expect(row.getByRole('button', { name: 'Run ahead of schedule' })).toHaveCount(0)
  const recordedTab = await orcaPage.evaluate(async (automationId) => {
    const state = window.__store?.getState()
    const response = await window.api.runtime.call({
      method: 'automation.runs',
      params: { automationId }
    })
    const result = response.ok ? response.result : null
    const run =
      typeof result === 'object' &&
      result !== null &&
      'runs' in result &&
      Array.isArray(result.runs)
        ? result.runs.find(
            (value: unknown): value is { terminalSessionId: string } =>
              typeof value === 'object' &&
              value !== null &&
              'terminalSessionId' in value &&
              typeof value.terminalSessionId === 'string'
          )
        : null
    if (!state || !run) {
      throw new Error('Dispatched automation tab missing')
    }
    state.setTabCustomTitle(run.terminalSessionId, 'Recorded automation session')
    return run.terminalSessionId
  }, automationId)
  await orcaPage.screenshot({ path: testInfo.outputPath('view-run-row.png') })
  await shortcut.click()

  await expect(orcaPage.getByRole('heading', { name: 'Automations', exact: true })).toHaveCount(0)
  await expect(
    orcaPage.getByText('Recorded automation session', { exact: true }).first()
  ).toBeVisible()
  await expect
    .poll(() =>
      orcaPage.evaluate(() => {
        const state = window.__store?.getState()
        return { workspaceId: state?.activeWorktreeId, tabId: state?.activeTabId }
      })
    )
    .toEqual({ workspaceId, tabId: recordedTab })
  await orcaPage.screenshot({ path: testInfo.outputPath('recorded-session-open.png') })
})
