import type { ElectronApplication, Page } from '@stablyai/playwright-test'
import { expect } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import { createRestartSession } from './desktop/electron-fixtures/orca-restart'
import { waitForSessionReady } from './desktop/renderer-probes/store'

async function openTitlebarNameSetting(page: Page) {
  await page.evaluate(() => {
    const state = window.__store?.getState()
    state?.openSettingsTarget({ pane: 'appearance', repoId: null })
    state?.openSettingsPage()
    state?.setSettingsSearchQuery('Titlebar App Name')
  })
  // Search lists matches beside the pane; opening one reveals the row inside its collapsed group.
  await page.getByText('Titlebar app name', { exact: true }).first().click()
  return page.getByRole('textbox', { name: 'Titlebar app name', exact: true })
}

// oxlint-disable-next-line no-empty-pattern -- The restart fixture owns both isolated launches.
test('a titlebar name edit updates the label and survives relaunch', async ({}, testInfo) => {
  test.skip(process.platform !== 'darwin', 'The desktop text label is shown on macOS')
  const session = createRestartSession(testInfo)
  let app: ElectronApplication | undefined
  try {
    const first = await session.launch()
    app = first.app
    await waitForSessionReady(first.page)
    const label = first.page.locator('.titlebar-app-name')
    await expect(label).toHaveText(/^lourot\/orca v\d+\.\d+\.\d+\S*$/)
    const defaultLabel = await label.innerText()
    const name = await openTitlebarNameSetting(first.page)
    await name.fill('Example workspace')
    await name.blur()
    await first.page.evaluate(() => window.__store?.getState().closeSettingsPage())
    await expect(label).toHaveText(/^Example workspace v\d+\.\d+\.\d+\S*$/)

    await session.close(app)
    app = undefined
    const second = await session.launch()
    app = second.app
    await waitForSessionReady(second.page)
    const savedLabel = second.page.locator('.titlebar-app-name')
    await expect(savedLabel).toHaveText(/^Example workspace v\d+\.\d+\.\d+\S*$/)

    const savedName = await openTitlebarNameSetting(second.page)
    await savedName.fill('  ')
    await savedName.blur()
    await second.page.evaluate(() => window.__store?.getState().closeSettingsPage())
    await expect(savedLabel).toHaveText(defaultLabel.replace(/\s+/g, ' '))
  } finally {
    await session.dispose(app)
  }
})
