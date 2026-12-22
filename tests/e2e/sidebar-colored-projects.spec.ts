import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runProcess } from '@orca/process-host'
import { test } from './desktop/electron-fixtures/orca-app'
import { expect } from '@stablyai/playwright-test'
import {
  getAllWorktreeIds,
  waitForActiveWorktree,
  waitForSessionReady
} from './desktop/renderer-probes/store'

test('color filtering keeps uncolored siblings and composes with the text query', async ({
  orcaPage,
  registerPostElectronShutdownCleanup
}, testInfo) => {
  await waitForSessionReady(orcaPage)
  await waitForActiveWorktree(orcaPage)
  await orcaPage.setViewportSize({ width: 1280, height: 900 })
  const [coloredId, siblingId] = await getAllWorktreeIds(orcaPage)
  expect(siblingId).toBeDefined()

  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'orca-colored-projects-')))
  registerPostElectronShutdownCleanup(async () => rmSync(root, { recursive: true, force: true }))
  const repoPath = path.join(root, 'uncolored-project')
  mkdirSync(repoPath)
  writeFileSync(path.join(repoPath, 'seed.txt'), 'seed\n')
  for (const args of [
    ['init'],
    ['add', '.'],
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-m',
      'seed'
    ]
  ]) {
    const result = await runProcess({ program: 'git', args, cwd: repoPath, timeoutMs: 10_000 })
    expect(result.code, result.stderr).toBe(0)
  }
  const other = await orcaPage.evaluate(async (repoPath) => {
    await window.api.repos.add({ path: repoPath })
    const state = window.__store!.getState()
    await state.awaitLocalRepoCatalogSettlement()
    const repo = window.__store!.getState().repos.find((row) => row.path === repoPath)
    if (!repo) {
      throw new Error('Missing uncolored project')
    }
    await state.fetchWorktrees(repo.id)
    const worktree = window.__store!.getState().worktreesByRepo[repo.id]?.[0]
    if (!worktree) {
      throw new Error('Missing uncolored workspace')
    }
    state.setGroupBy('repo')
    state.setShowSleepingWorkspaces(true)
    state.setHideDefaultBranchWorkspace(false)
    return { repoId: repo.id, worktreeId: worktree.id }
  }, repoPath)

  const sidebar = orcaPage.locator('[data-worktree-sidebar]')
  const row = (id: string) => sidebar.locator(`[data-worktree-id="${id}"]`)
  const toggle = orcaPage.getByRole('button', {
    name: 'Projects with colored workspaces',
    exact: true
  })
  const field = orcaPage.getByRole('textbox', { name: 'Filter projects, tags and workspaces' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(row(other.worktreeId)).toBeVisible()
  await expect(sidebar.locator(`[data-repo-header-id="${other.repoId}"]`)).toBeVisible()
  await orcaPage.evaluate(async (id) => {
    await window.__store!.getState().updateWorktreeMeta(id, { colorTag: '#ef4444' })
  }, coloredId)
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect(toggle).toHaveAttribute('data-state', 'on')
  await expect(row(coloredId)).toBeVisible()
  await expect(row(siblingId)).toBeVisible()
  await expect(row(other.worktreeId)).toHaveCount(0)
  await expect(sidebar.locator(`[data-repo-header-id="${other.repoId}"]`)).toHaveCount(0)

  for (const theme of ['light', 'dark'] as const) {
    for (const width of [360, 260]) {
      await orcaPage.evaluate(
        async ({ theme, width }) => {
          const state = window.__store!.getState()
          state.setSidebarWidth(width)
          await state.updateSettings({ theme })
        },
        { theme, width }
      )
      await expect(row(siblingId)).toBeVisible()
      await orcaPage.screenshot({
        path: testInfo.outputPath(`colored-${theme}-${width}.png`),
        clip: { x: 0, y: 0, width: width + 80, height: 750 }
      })
    }
  }

  const siblingName = await orcaPage.evaluate(
    (id) =>
      window
        .__store!.getState()
        .allWorktrees()
        .find((row) => row.id === id)?.displayName ?? '',
    siblingId
  )
  expect(siblingName).not.toBe('')
  await field.fill(siblingName)
  await expect(row(siblingId)).toBeVisible()
  await field.press('Escape')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')

  const collapsedKey = await orcaPage.evaluate(async (id) => {
    const store = window.__store!
    const state = store.getState()
    const workspace = state.allWorktrees().find((row) => row.id === id)
    if (!workspace) {
      throw new Error('Missing colored workspace')
    }
    const setup = state.projectHostSetups.find((row) => row.repoId === workspace.repoId)
    const key = `project:${setup?.projectId ?? workspace.repoId}`
    await window.api.ui.set({ groupBy: 'repo', collapsedGroups: [key] })
    store.setState({ collapsedGroups: new Set([key]) })
    return key
  }, coloredId)
  await expect(row(siblingId)).toBeHidden()
  await toggle.press('Space')
  await toggle.press('Enter')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect(row(siblingId)).toBeHidden()
  expect(await orcaPage.evaluate(() => [...window.__store!.getState().collapsedGroups])).toContain(
    collapsedKey
  )
  await orcaPage.screenshot({
    path: testInfo.outputPath('collapsed.png'),
    clip: { x: 0, y: 0, width: 340, height: 750 }
  })
  await orcaPage.evaluate(async () => {
    await window.api.ui.set({ collapsedGroups: [] })
    window.__store!.setState({ collapsedGroups: new Set() })
  })

  await orcaPage.evaluate(async (id) => {
    await window.__store!.getState().updateWorktreeMeta(id, { colorTag: null })
  }, coloredId)
  await expect(row(siblingId)).toHaveCount(0)
  await expect(toggle).toBeVisible()
  await orcaPage.screenshot({
    path: testInfo.outputPath('empty.png'),
    clip: { x: 0, y: 0, width: 340, height: 750 }
  })

  await toggle.focus()
  await toggle.press('Space')
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(row(siblingId)).toBeVisible()
  await expect(row(other.worktreeId)).toBeVisible()
  await toggle.click()
  await orcaPage.getByRole('button', { name: 'Clear Filters', exact: true }).click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(row(other.worktreeId)).toBeVisible()
})
