import { test } from './desktop/electron-fixtures/orca-app'
import { expect } from '@stablyai/playwright-test'
import {
  getAllWorktreeIds,
  waitForActiveWorktree,
  waitForSessionReady
} from './desktop/renderer-probes/store'
import { writeWorkspaceMeta } from './fork-helpers/repo-with-workspaces'

test('the bell filters normal workspace rows and restores saved expansion', async ({
  orcaPage
}, testInfo) => {
  await waitForSessionReady(orcaPage)
  const quietId = await waitForActiveWorktree(orcaPage)
  const busyId = (await getAllWorktreeIds(orcaPage)).find((id) => id !== quietId)
  expect(busyId).toBeTruthy()
  if (!busyId) {
    throw new Error('The fixture needs two workspaces')
  }
  // A base no workspace checks out keeps the busy row off the quiet main checkout's project tree:
  // the filter keeps a matching child's ancestors visible.
  await writeWorkspaceMeta(orcaPage, [
    { worktreeId: busyId, updates: { baseRef: 'refs/heads/activity-filter-unrelated-base' } }
  ])
  await orcaPage.setViewportSize({ width: 1280, height: 900 })
  const seeded = await orcaPage.evaluate(async (id) => {
    const store = window.__store!
    const state = store.getState()
    state.setGroupBy('repo')
    state.setShowSleepingWorkspaces(true)
    state.setHideDefaultBranchWorkspace(false)
    state.setWorkspaceActivityOnly(false)
    const workspace = state.allWorktrees().find((row) => row.id === id)
    if (!workspace) {
      throw new Error('Missing fixture workspace')
    }
    const tab = state.tabsByWorktree[id]?.[0] ?? state.createTab(id)
    const paneKey = `${tab.id}:11111111-1111-4111-8111-111111111111`
    const timestamp = Date.now()
    state.setAgentStatus(
      paneKey,
      { state: 'done', agentType: 'claude', prompt: 'Activity filter example' },
      undefined,
      { updatedAt: timestamp, stateStartedAt: timestamp },
      { tabId: tab.id, worktreeId: id, connectionId: null }
    )
    store.setState({ acknowledgedAgentsByPaneKey: {} })
    const setup = state.projectHostSetups.find((row) => row.repoId === workspace.repoId)
    const collapsedKey = `project:${setup?.projectId ?? workspace.repoId}`
    await window.api.ui.set({ collapsedGroups: [collapsedKey] })
    store.setState({ collapsedGroups: new Set([collapsedKey]) })
    return { paneKey, timestamp, collapsedKey, repoId: workspace.repoId }
  }, busyId)

  const sidebar = orcaPage.locator('[data-worktree-sidebar]')
  const row = (id: string) => sidebar.locator(`[data-worktree-id="${id}"]`)
  await expect(row(busyId)).toBeHidden()
  const bell = orcaPage.getByRole('button', {
    name: 'Filter workspaces with activity',
    exact: true
  })
  await bell.click()
  const activeBell = orcaPage.getByRole('button', { name: 'Turn off activity filter', exact: true })
  await expect(activeBell).toHaveAttribute('aria-pressed', 'true')
  await expect(row(busyId)).toBeVisible()
  await expect(row(quietId)).toHaveCount(0)
  await expect(sidebar.locator(`[data-repo-header-id="${seeded.repoId}"]`)).toBeVisible()
  const query = orcaPage.getByRole('textbox', {
    name: 'Filter projects, tags and workspaces',
    exact: true
  })
  await expect(query).toBeVisible()
  for (const theme of ['light', 'dark'] as const) {
    for (const width of [260, 360]) {
      await orcaPage.evaluate(
        async ({ theme, width }) => {
          const state = window.__store!.getState()
          state.setSidebarWidth(width)
          await state.updateSettings({ theme })
        },
        { theme, width }
      )
      await expect(row(busyId)).toBeVisible()
      await orcaPage.screenshot({
        path: testInfo.outputPath(`activity-${theme}-${width}.png`),
        clip: { x: 0, y: 0, width: width + 60, height: 750 }
      })
    }
  }
  await query.fill('no-matching-workspace')
  await expect(row(busyId)).toHaveCount(0)
  await expect(orcaPage.getByText('No workspaces found', { exact: true })).toBeVisible()
  await orcaPage.screenshot({
    path: testInfo.outputPath('activity-empty.png'),
    clip: { x: 0, y: 0, width: 420, height: 750 }
  })
  await query.fill('')
  await expect(row(busyId)).toBeVisible()
  await row(busyId).click()
  await expect
    .poll(() => orcaPage.evaluate(() => window.__store!.getState().activeWorktreeId))
    .toBe(busyId)
  await orcaPage.evaluate(({ paneKey, timestamp }) => {
    window.__store!.setState({ acknowledgedAgentsByPaneKey: { [paneKey]: timestamp } })
  }, seeded)
  await expect(row(busyId)).toBeVisible()
  await orcaPage.keyboard.press(process.platform === 'darwin' ? 'Meta+1' : 'Control+1')
  await expect(activeBell).toHaveAttribute('aria-pressed', 'true')
  await activeBell.click()
  await expect(bell).toHaveAttribute('aria-pressed', 'false')
  await expect(row(busyId)).toBeHidden()
  expect(await orcaPage.evaluate(() => [...window.__store!.getState().collapsedGroups])).toEqual([
    seeded.collapsedKey
  ])
  await orcaPage.screenshot({
    path: testInfo.outputPath('activity-off-collapsed.png'),
    clip: { x: 0, y: 0, width: 420, height: 750 }
  })
})
