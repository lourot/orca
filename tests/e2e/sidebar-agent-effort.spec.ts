import { expect } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import { waitForActiveWorktree, waitForSessionReady } from './desktop/renderer-probes/store'
import { worktreeRow } from './workspaces/sidebar/worktree-row-locators'

test.use({ minimumSeededWorktreeCount: 1 })

test('sidebar effort follows live IPC in Full and Compact rows', async ({
  electronApp,
  orcaPage
}) => {
  await waitForSessionReady(orcaPage)
  const worktreeId = await waitForActiveWorktree(orcaPage)
  const { tabId, paneKey } = await orcaPage.evaluate((worktreeId) => {
    const store = window.__store
    if (!store) {
      throw new Error('Renderer store is unavailable')
    }
    const state = store.getState()
    const tab = state.tabsByWorktree[worktreeId]?.[0] ?? state.createTab(worktreeId)
    const layout = state.terminalLayoutsByTabId[tab.id]
    const leafId =
      layout?.activeLeafId ??
      (layout?.root?.type === 'leaf' ? layout.root.leafId : '11111111-1111-4111-8111-111111111111')
    const paneKey = `${tab.id}:${leafId}`
    state.setShowAgentModels(true)
    if (!state.worktreeCardProperties.includes('inline-agents')) {
      state.setWorktreeCardProperties([...state.worktreeCardProperties, 'inline-agents'])
    }
    const now = Date.now()
    state.setAgentStatus(
      paneKey,
      {
        state: 'working',
        prompt: 'Review the implementation',
        agentType: 'codex',
        model: 'GPT-6.1 Sol'
      },
      undefined,
      { updatedAt: now, stateStartedAt: now - 60_000 },
      { tabId: tab.id, worktreeId }
    )
    store.setState({ sidebarWidth: 220 })
    return { tabId: tab.id, paneKey }
  }, worktreeId)
  const card = worktreeRow(orcaPage, worktreeId)
  for (const mode of ['full', 'compact'] as const) {
    await orcaPage.evaluate(
      (mode) => window.__store?.getState().setAgentActivityDisplayMode(mode),
      mode
    )
    for (const effort of ['high', 'medium', undefined]) {
      await electronApp.evaluate(
        ({ BrowserWindow }, { worktreeId, tabId, paneKey, effort }) => {
          const window = BrowserWindow.getAllWindows().find((candidate) => !candidate.isDestroyed())
          if (!window) {
            throw new Error('Renderer window is unavailable')
          }
          const now = Date.now()
          window.webContents.send('agentStatus:set', {
            paneKey,
            tabId,
            worktreeId,
            connectionId: null,
            state: 'working',
            prompt: 'Review the implementation',
            agentType: 'codex',
            model: 'GPT-6.1 Sol',
            effort,
            receivedAt: now,
            stateStartedAt: now - 60_000
          })
        },
        { worktreeId, tabId, paneKey, effort }
      )
      const label = card.locator('[data-agent-effort]')
      if (effort) {
        await expect(label).toHaveAttribute('data-agent-effort', effort)
        expect(
          await label.evaluate((element) => element.previousElementSibling?.getAttribute('title'))
        ).toBe('GPT-6.1 Sol')
        expect(
          await label.evaluate((element) => {
            const parent = element.parentElement
            return (
              parent !== null &&
              element.getBoundingClientRect().right <= parent.getBoundingClientRect().right
            )
          })
        ).toBe(true)
      } else {
        await expect(label).toHaveCount(0)
      }
    }
  }
})
