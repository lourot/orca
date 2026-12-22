import { test } from './desktop/electron-fixtures/orca-app'
import { expect } from '@stablyai/playwright-test'
import { waitForActiveWorktree, waitForSessionReady } from './desktop/renderer-probes/store'
import {
  addRepoWithWorkspaces,
  linkWorkspaces,
  writeWorkspaceMeta
} from './fork-helpers/repo-with-workspaces'

test('reveals filtered and folded agents without changing unrelated projects or selection', async ({
  orcaPage,
  electronApp
}, testInfo) => {
  await waitForSessionReady(orcaPage)
  await orcaPage.setViewportSize({ width: 1400, height: 1000 })
  expect(
    await electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().every((window) => !window.isVisible())
    )
  ).toBe(true)
  const activeId = await waitForActiveWorktree(orcaPage)
  const quietRepoId = await orcaPage.evaluate(
    (id) => window.__store?.getState().getKnownWorktreeById(id)?.repoId,
    activeId
  )
  if (!quietRepoId) {
    throw new Error('The seed workspace is unavailable')
  }
  const repo = await addRepoWithWorkspaces(orcaPage, testInfo, 1)
  const childId = repo.ids[0]
  if (!childId) {
    throw new Error('The child workspace is unavailable')
  }
  await writeWorkspaceMeta(orcaPage, [
    { worktreeId: repo.mainId, updates: { displayName: 'Reveal parent' } },
    { worktreeId: childId, updates: { displayName: 'Reveal child' } }
  ])
  await linkWorkspaces(orcaPage, [{ childId, parentId: repo.mainId }])
  const quietKey = `project:repo:${quietRepoId}`
  const parentKey = `project-tree:local|${repo.mainId}`
  const projectKey = `project:repo:${repo.repoId}`
  await orcaPage.evaluate(
    async ({ childId, quietKey, parentKey, projectKey }) => {
      const store = window.__store!
      const state = store.getState()
      await state.updateSettings({
        compactWorktreeCards: true,
        experimentalNewWorktreeCardStyle: false
      })
      state.setGroupBy('repo')
      state.setSortBy('manual')
      state.setSidebarOpen(true)
      state.setAgentActivityDisplayMode('compact')
      state.setWorktreeCardProperties(['status'])
      const leaf = '11111111-1111-4111-8111-111111111111'
      const rootKey = `reveal-root:${leaf}`
      const now = Date.now()
      const entries = ['root', 'second', 'idle-a', 'idle-b'].map((id, index) => ({
        paneKey: `reveal-${id}:${leaf}`,
        tabId: `reveal-${id}`,
        worktreeId: childId,
        connectionId: null,
        agentType: 'codex',
        state: 'waiting' as const,
        prompt: `Reveal agent ${id}`,
        updatedAt: index < 2 ? now : now - 86_400_000,
        stateStartedAt: now - 86_400_000,
        stateHistory: [],
        ...(index >= 2
          ? { orchestration: { taskId: id, dispatchId: id, parentPaneKey: rootKey } }
          : {})
      }))
      store.setState({
        tabsByWorktree: {
          ...state.tabsByWorktree,
          [childId]: entries.map((entry) => ({
            id: entry.tabId,
            ptyId: null,
            worktreeId: childId,
            title: 'Codex',
            customTitle: null,
            color: null,
            sortOrder: 0,
            createdAt: now
          }))
        },
        workspaceProjectQuery: 'no matching projects',
        workspaceActivityOnly: true,
        workspaceColoredProjectsOnly: true,
        showSleepingWorkspaces: false
      })
      for (const entry of entries) {
        state.setAgentStatus(
          entry.paneKey,
          { state: entry.state, agentType: 'codex', prompt: entry.prompt },
          undefined,
          { updatedAt: entry.updatedAt, stateStartedAt: entry.stateStartedAt },
          { tabId: entry.tabId, worktreeId: childId, connectionId: null }
        )
      }
      const orchestration: Record<
        string,
        { taskId: string; dispatchId: string; parentPaneKey: string }
      > = {}
      for (const entry of entries) {
        if ('orchestration' in entry && entry.orchestration) {
          orchestration[entry.paneKey] = entry.orchestration
        }
      }
      state.setRuntimeAgentOrchestrationByPaneKey(orchestration)
      state.setCollapsedGroups(new Set([quietKey, projectKey, parentKey]))
    },
    { childId, quietKey, parentKey, projectKey }
  )
  const button = orcaPage.getByRole('button', { name: 'Reveal all agents', exact: true })
  const sidebar = orcaPage.locator('#workspace-list-region')
  await expect(button).toBeVisible()
  await expect(button).toHaveAttribute('data-agents-hidden', 'true')
  expect(await orcaPage.evaluate(() => [...window.__store!.getState().collapsedGroups])).toContain(
    quietKey
  )
  for (const theme of ['light', 'dark'] as const) {
    for (const width of [280, 220]) {
      await orcaPage.evaluate(
        async ({ theme, width }) => {
          const state = window.__store!.getState()
          await state.updateSettings({ theme })
          state.setSidebarWidth(width)
        },
        { theme, width }
      )
      await expect(button).toHaveAttribute('data-agents-hidden', 'true')
      await sidebar.screenshot({ path: testInfo.outputPath(`highlighted-${theme}-${width}.png`) })
    }
  }
  await button.focus()
  await button.press('Enter')
  for (const id of ['root', 'second', 'idle-a', 'idle-b']) {
    await expect(sidebar.getByText(`Reveal agent ${id}`, { exact: true })).toBeVisible()
  }
  await expect(button).not.toHaveAttribute('data-agents-hidden', 'true')
  expect(await orcaPage.evaluate(() => window.__store?.getState().activeWorktreeId)).toBe(activeId)
  expect(await orcaPage.evaluate(() => [...window.__store!.getState().collapsedGroups])).toEqual([
    quietKey
  ])
  await button.click()
  await expect(sidebar.getByText('Reveal agent idle-a', { exact: true })).toBeVisible()

  for (const theme of ['light', 'dark'] as const) {
    for (const width of [280, 220]) {
      await orcaPage.evaluate(
        async ({ theme, width }) => {
          const state = window.__store!.getState()
          await state.updateSettings({ theme })
          state.setSidebarWidth(width)
        },
        { theme, width }
      )
      await expect(button).toBeVisible()
      await sidebar.screenshot({ path: testInfo.outputPath(`revealed-${theme}-${width}.png`) })
      expect(
        await button.evaluate((element) => {
          const header = element.closest('.group\\/sidebar-header')
          return header ? header.scrollWidth <= header.clientWidth : false
        })
      ).toBe(true)
    }
  }
  await orcaPage.evaluate(() => {
    const store = window.__store!
    const state = store.getState()
    for (const id of ['root', 'second', 'idle-a', 'idle-b']) {
      state.removeAgentStatusByTabPrefix(`reveal-${id}`)
    }
    state.setRuntimeAgentOrchestrationByPaneKey({})
    store.setState({ tabsByWorktree: {}, unifiedTabsByWorktree: {} })
  })
  await expect(button).toBeDisabled()
  for (const theme of ['light', 'dark'] as const) {
    for (const width of [280, 220]) {
      await orcaPage.evaluate(
        async ({ theme, width }) => {
          const state = window.__store!.getState()
          await state.updateSettings({ theme })
          state.setSidebarWidth(width)
        },
        { theme, width }
      )
      await sidebar.screenshot({ path: testInfo.outputPath(`no-agents-${theme}-${width}.png`) })
    }
  }
})
