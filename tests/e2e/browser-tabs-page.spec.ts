// The sidebar Browsers page lists open browser tabs across workspaces and recent local files.

import { rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import type { Locator, Page } from '@stablyai/playwright-test'
import {
  ensureTerminalVisible,
  getActiveTabType,
  getActiveWorktreeId,
  getBrowserTabs,
  switchToOtherWorktree,
  waitForActiveWorktree,
  waitForSessionReady
} from './desktop/renderer-probes/store'

const PAGE_TITLE = 'Browser page e2e report'

async function openBrowserPage(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Browser', exact: true }).click()
  const main = page.locator('main').filter({ has: page.getByRole('heading', { name: 'Browser', exact: true }) })
  await expect(main).toBeVisible()
  return main
}

function section(main: Locator, heading: string): Locator {
  return main
    .locator('section')
    .filter({ has: main.page().getByRole('heading', { name: heading }) })
}

test.describe('Browsers page', () => {
  let filePath: string | null = null

  test.beforeEach(async ({ orcaPage }) => {
    await waitForSessionReady(orcaPage)
    await waitForActiveWorktree(orcaPage)
    await ensureTerminalVisible(orcaPage)
  })

  test.afterEach(() => {
    if (filePath) {
      rmSync(filePath, { force: true })
    }
  })

  test('jumps to a tab in another workspace, then reopens the closed file in the workspace holding it', async ({
    orcaPage
  }) => {
    const ownerWorktreeId = (await getActiveWorktreeId(orcaPage))!
    const ownerPath = await orcaPage.evaluate(
      (id) =>
        Object.values(window.__store?.getState().worktreesByRepo ?? {})
          .flat()
          .find((worktree) => worktree.id === id)?.path ?? null,
      ownerWorktreeId
    )
    expect(ownerPath).not.toBeNull()
    // Inside the owner's folder: a `file:` entry records no workspace, so reopening finds it by path.
    filePath = path.join(ownerPath!, 'browser-page-e2e-report.html')
    writeFileSync(filePath, `<!doctype html><title>${PAGE_TITLE}</title><p>ok</p>`)
    const fileUrl = pathToFileURL(filePath).href
    await orcaPage.evaluate(
      ({ worktreeId, url }) => {
        window.__store?.getState().createBrowserTab(worktreeId, url, { activate: true })
      },
      { worktreeId: ownerWorktreeId, url: fileUrl }
    )
    await expect
      .poll(
        () =>
          orcaPage.evaluate(
            (url) =>
              window.__store?.getState().browserUrlHistory.some((entry) => entry.url === url) ??
              false,
            fileUrl
          ),
        { timeout: 20_000 }
      )
      .toBe(true)

    expect(await switchToOtherWorktree(orcaPage, ownerWorktreeId)).not.toBeNull()

    let main = await openBrowserPage(orcaPage)
    await section(main, 'Open tabs')
      .getByRole('button', { name: new RegExp(PAGE_TITLE) })
      .click()

    await expect.poll(() => getActiveWorktreeId(orcaPage)).toBe(ownerWorktreeId)
    await expect.poll(() => getActiveTabType(orcaPage)).toBe('browser')
    await expect(main).toBeHidden()

    const pageId = await orcaPage.evaluate(
      (url) =>
        Object.values(window.__store?.getState().browserPagesByWorkspace ?? {})
          .flat()
          .find((page) => page?.url === url)?.id ?? null,
      fileUrl
    )
    expect(pageId).not.toBeNull()
    await orcaPage.evaluate((id) => window.__store?.getState().closeBrowserPage(id), pageId!)
    expect(await switchToOtherWorktree(orcaPage, ownerWorktreeId)).not.toBeNull()

    main = await openBrowserPage(orcaPage)
    const localFiles = section(main, 'Recent local files')
    const fileRow = localFiles.getByRole('button', { name: new RegExp(PAGE_TITLE) })
    await expect(fileRow).toBeVisible()
    await expect(fileRow).not.toContainText('Open')
    await fileRow.click()

    await expect.poll(() => getActiveWorktreeId(orcaPage)).toBe(ownerWorktreeId)
    await expect
      .poll(async () =>
        (await getBrowserTabs(orcaPage, ownerWorktreeId)).some((tab) => tab.url === fileUrl)
      )
      .toBe(true)

    main = await openBrowserPage(orcaPage)
    const row = section(main, 'Recent local files').locator('li', { hasText: PAGE_TITLE })
    await row.hover()
    await row.getByRole('button', { name: 'Remove from history' }).click()
    await expect(row).toHaveCount(0)
  })
})
