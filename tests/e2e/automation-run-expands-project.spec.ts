/**
 * A run that starts in a collapsed project must open the project that holds it,
 * and must not navigate there.
 *
 * E2E rather than a unit test because the group keys and the rendered headers come
 * from the same state by different paths, and the start reaches the sidebar through
 * preload and the app-lifetime bridge. Only the real app proves they agree. Main's
 * side (publishing `startedRun` once, after the durable write) is unit-tested in
 * `automation-run-writer.test.ts`.
 */

import { test } from './desktop/electron-fixtures/orca-app'
import { expect } from '@stablyai/playwright-test'
import {
  getActiveWorktreeId,
  waitForActiveWorktree,
  waitForSessionReady
} from './desktop/renderer-probes/store'

test('a started run opens the collapsed project holding its workspace, without navigating', async ({
  orcaPage,
  electronApp
}) => {
  await waitForSessionReady(orcaPage)
  const activeWorktreeId = await waitForActiveWorktree(orcaPage)

  const target = await orcaPage.evaluate((activeId) => {
    const store = window.__store
    if (!store) {
      throw new Error('window.__store is not available')
    }
    const worktree = Object.values(store.getState().worktreesByRepo)
      .flat()
      .find((candidate) => candidate.id !== activeId && (candidate.hostId ?? 'local') === 'local')
    return worktree ? worktree.id : null
  }, activeWorktreeId)

  test.skip(!target, 'needs the seeded secondary worktree so the run target is not already active')
  if (!target) {
    return
  }

  const sidebar = orcaPage.locator('[data-worktree-sidebar]')
  const targetRow = sidebar.locator(`[data-worktree-id="${target}"]`)
  await expect(targetRow).toBeVisible()

  // Collapse every project header the way the sidebar itself persists it.
  await orcaPage.evaluate(async () => {
    const store = window.__store
    if (!store) {
      throw new Error('window.__store is not available')
    }
    store.getState().setGroupBy('repo')
    const collapsedGroups = store
      .getState()
      .projectHostSetups.map((setup) => `project:${setup.projectId}`)
    await window.api.ui.set({ groupBy: 'repo', collapsedGroups })
    store.setState({ collapsedGroups: new Set(collapsedGroups) })
  })
  await expect(targetRow).toBeHidden()

  // The event main publishes once a local run first reaches `dispatched`.
  await electronApp.evaluate(({ BrowserWindow }, workspaceId) => {
    const [window] = BrowserWindow.getAllWindows()
    if (!window) {
      throw new Error('No Orca window to publish into')
    }
    window.webContents.send('automations:changed', {
      reason: 'run',
      selector: { kind: 'self' },
      startedRun: {
        runId: 'e2e-expand-run',
        workspaceId,
        owner: { selector: { kind: 'self' } }
      }
    })
  }, target)

  await expect(targetRow).toBeVisible()
  expect(await getActiveWorktreeId(orcaPage)).toBe(activeWorktreeId)
})
