import type { Page } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import { expect } from '@stablyai/playwright-test'
import {
  createRestartSession,
  attachRepoAndOpenTerminal
} from './desktop/electron-fixtures/orca-restart'
import { waitForSessionReady } from './desktop/renderer-probes/store'
import { addRepoWithWorkspaces, writeWorkspaceMeta } from './fork-helpers/repo-with-workspaces'

test.use({ seedTestRepo: false, launchEnv: { ORCA_BACKGROUND_LAUNCH: '1' } })

/** Exercise the actual divider rather than injecting the requested width into the store. */
async function resizeSidebar(page: Page, width: number): Promise<void> {
  const divider = page.locator('[data-sidebar-resize-handle]').first()
  await divider.hover()
  const box = await divider.boundingBox()
  if (!box) {
    throw new Error('Sidebar divider is not rendered')
  }
  const startX = box.x + 2
  const startY = box.y + box.height / 2
  await expect
    .poll(() =>
      page.evaluate(
        ({ x, y }) =>
          Boolean(document.elementFromPoint(x, y)?.closest('[data-sidebar-resize-handle]')),
        { x: startX, y: startY }
      )
    )
    .toBe(true)
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(width, box.y + box.height / 2, { steps: 8 })
  await page.mouse.up()
}

test('project tree nests by followed base branch and supports both card styles', async ({
  orcaPage,
  electronApp
}, testInfo) => {
  await waitForSessionReady(orcaPage)
  await orcaPage.setViewportSize({ width: 1400, height: 900 })
  expect(
    await electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().every((window) => !window.isVisible())
    )
  ).toBe(true)
  const repo = await addRepoWithWorkspaces(orcaPage, testInfo, 4)
  const [, childId] = repo.ids
  if (!childId) {
    throw new Error('The child fixture is missing')
  }
  await writeWorkspaceMeta(
    orcaPage,
    repo.ids.map((worktreeId, index) => ({
      worktreeId,
      updates: {
        displayName:
          ['Base workspace', 'Child workspace', 'Grandchild workspace', 'Sibling workspace'][
            index
          ] ?? 'Workspace',
        baseRef:
          index === 0
            ? 'refs/heads/main'
            : index === 2
              ? 'refs/heads/workspace-1'
              : 'refs/heads/workspace-0',
        sortOrder: 4 - index,
        manualOrder: 4 - index
      }
    }))
  )
  await orcaPage.evaluate(async () => {
    const store = window.__store
    if (!store) {
      throw new Error('Test store is unavailable')
    }
    await window.api.ui.set({ groupBy: 'repo', sortBy: 'manual', collapsedGroups: [] })
    const state = store.getState()
    state.setGroupBy('repo')
    state.setSortBy('manual')
    state.setSidebarOpen(true)
    store.setState({
      showSleepingWorkspaces: true,
      hideDefaultBranchWorkspace: false,
      filterRepoIds: [],
      collapsedGroups: new Set()
    })
    await state.setKeybindingOverride('sidebar.childWorkspaces.toggle', ['Mod+Alt+H'])
  })
  const sidebar = orcaPage.locator('[data-worktree-sidebar]')
  const base = sidebar.getByText('Base workspace', { exact: true })
  const child = sidebar.getByText('Child workspace', { exact: true })
  const grandchild = sidebar.getByText('Grandchild workspace', { exact: true })
  for (const newStyle of [false, true]) {
    for (const theme of ['light', 'dark'] as const) {
      await orcaPage.evaluate(
        async ({ newStyle, theme }) => {
          await window.__store
            ?.getState()
            .updateSettings({ experimentalNewWorktreeCardStyle: newStyle, theme })
        },
        { newStyle, theme }
      )
      await expect(base).toBeVisible()
      await expect(child).toBeVisible()
      await expect(grandchild).toBeVisible()
      await expect
        .poll(async () => {
          const surfaces = [base, child, grandchild].map((label) =>
            label.locator('xpath=ancestor::*[@data-worktree-card-surface][1]')
          )
          const boxes = await Promise.all(surfaces.map((surface) => surface.boundingBox()))
          return boxes.every((box, index) => {
            const previous = boxes[index - 1]
            return (
              box &&
              (!previous ||
                (box.y >= previous.y + previous.height && Math.abs(box.x - previous.x - 32) < 0.5))
            )
          })
        })
        .toBe(true)
      await child.click()
      const baseRow = base.locator('xpath=ancestor::*[@role="option"][1]')
      const statusBox = await baseRow.locator('[data-worktree-card-status-slot]').boundingBox()
      if (!statusBox) {
        throw new Error('The parent activity indicator is missing')
      }
      // Child has a later sibling, so its connector is a straight trunk plus a tee.
      const branch = child
        .locator('xpath=ancestor::*[@data-worktree-lineage-row][1]')
        .locator('[data-worktree-lineage-guide="rail"]')
        .first()
      await expect
        .poll(() =>
          branch.evaluate(
            (element, center) => {
              const box = element.getBoundingClientRect()
              return Math.abs(box.x + box.width / 2 - center)
            },
            statusBox.x + statusBox.width / 2
          )
        )
        // A 1px rail centres half a pixel off the status slot's centre.
        .toBeLessThanOrEqual(0.5)
      await expect
        .poll(async () => {
          const stemBox = await base
            .locator('xpath=ancestor::*[@data-worktree-lineage-row][1]')
            .locator('[data-worktree-lineage-guide="stem"]')
            .boundingBox()
          const branchBox = await branch.boundingBox()
          return stemBox && branchBox
            ? Math.abs(stemBox.y + stemBox.height - branchBox.y)
            : Infinity
        })
        .toBeLessThan(0.5)
      await expect(baseRow.locator('[data-worktree-card-surface]')).not.toHaveAttribute(
        'data-worktree-card-active'
      )
      await sidebar.screenshot({
        path: testInfo.outputPath(`tree-${newStyle ? 'new' : 'legacy'}-${theme}-expanded.png`)
      })
      await baseRow.getByRole('button', { name: 'Hide 2 child workspaces', exact: true }).click()
      await expect(child).toBeHidden()
      await sidebar.screenshot({
        path: testInfo.outputPath(`tree-${newStyle ? 'new' : 'legacy'}-${theme}-collapsed.png`)
      })
      await baseRow.getByRole('button', { name: 'Show 2 child workspaces', exact: true }).click()
      await expect(child).toBeVisible()
    }
  }
  await child.click()
  await orcaPage.mouse.move(1300, 800)
  await orcaPage.keyboard.press('ControlOrMeta+Alt+KeyH')
  await expect(grandchild).toBeHidden()
  await orcaPage.keyboard.press('ControlOrMeta+Alt+KeyH')
  await expect(grandchild).toBeVisible()
  await writeWorkspaceMeta(orcaPage, [
    { worktreeId: childId, updates: { baseRef: 'refs/heads/main' } }
  ])
  await expect
    .poll(async () => {
      const baseBox = await base.boundingBox()
      const childBox = await child.boundingBox()
      return baseBox && childBox ? Math.abs(baseBox.x - childBox.x) : Infinity
    })
    .toBeLessThan(2)
})

test('sidebar widths above 500 px survive restart and stop at 800 px', async ({
  seededRepoPath
}, testInfo) => {
  const session = createRestartSession(testInfo, { ORCA_BACKGROUND_LAUNCH: '1' })
  let launch = await session.launch()
  try {
    await waitForSessionReady(launch.page)
    await attachRepoAndOpenTerminal(launch.page, seededRepoPath)
    await launch.page.setViewportSize({ width: 1400, height: 900 })
    await launch.page.evaluate(() => window.__store?.getState().setSidebarOpen(true))
    await resizeSidebar(launch.page, 700)
    await expect
      .poll(() => launch.page.evaluate(() => window.__store?.getState().sidebarWidth))
      .toBeGreaterThan(650)
    const savedWidth = await launch.page.evaluate(() => window.__store?.getState().sidebarWidth)
    await expect
      .poll(() => launch.page.evaluate(async () => (await window.api.ui.get()).sidebarWidth))
      .toBe(savedWidth)
    await session.close(launch.app)
    launch = await session.launch()
    await waitForSessionReady(launch.page)
    await launch.page.setViewportSize({ width: 1400, height: 900 })
    await expect
      .poll(() => launch.page.evaluate(() => window.__store?.getState().sidebarWidth))
      .toBe(savedWidth)
    await resizeSidebar(launch.page, 1100)
    await expect
      .poll(() => launch.page.evaluate(() => window.__store?.getState().sidebarWidth))
      .toBe(800)
    await launch.page.screenshot({ path: testInfo.outputPath('sidebar-800.png') })
  } finally {
    await session.dispose(launch.app)
  }
})
