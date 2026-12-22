import type { Page } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import { expect } from '@stablyai/playwright-test'
import {
  getAllWorktreeIds,
  waitForActiveWorktree,
  waitForSessionReady
} from './desktop/renderer-probes/store'
import { writeWorkspaceMeta } from './fork-helpers/repo-with-workspaces'
import { worktreeRow } from './workspaces/sidebar/worktree-row-locators'

async function openWorkspaceTagsSubmenu(page: Page, worktreeId: string): Promise<void> {
  await worktreeRow(page, worktreeId).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Tags' }).click()
}

async function openTagFilter(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Workspace options/ }).click()
  // Why the summary: the row context menu's own Tags item can still be mounted.
  // Why the keyboard: the submenu trigger keeps animating in, so a pointer click never sees it stable.
  const trigger = page.getByRole('menuitem', { name: 'Tags All', exact: true })
  await trigger.focus()
  await page.keyboard.press('ArrowRight')
}

// Why scoped: the active workspace's id also appears outside the sidebar.
function sidebarRow(page: Page, worktreeId: string) {
  return page.locator('[data-worktree-sidebar]').locator(`[data-worktree-id="${worktreeId}"]`)
}

function filterRow(page: Page, label: string) {
  return page.locator(`[data-tag-filter-label="${label}"]`)
}

// Why the keyboard: a pointer path to the row crosses the parent menu, which closes the submenu.
async function cycle(page: Page, label: string): Promise<void> {
  await filterRow(page, label).focus()
  await page.keyboard.press('Enter')
}

async function closeMenus(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
}

test.describe('Sidebar tag filter', () => {
  test.beforeEach(async ({ orcaPage }) => {
    await waitForSessionReady(orcaPage)
    await waitForActiveWorktree(orcaPage)
    // A base no workspace checks out keeps the second workspace out of the main checkout's project
    // tree, where a filter would keep a matching child's parent visible.
    const [, secondId] = await getAllWorktreeIds(orcaPage)
    await writeWorkspaceMeta(orcaPage, [
      { worktreeId: secondId, updates: { baseRef: 'refs/heads/filter-spec-unrelated-base' } }
    ])
  })

  test('tags a workspace, shows its chip, and cycles the Workspace options tag filter', async ({
    orcaPage
  }) => {
    const [taggedId, untaggedId] = await getAllWorktreeIds(orcaPage)
    expect(untaggedId).toBeDefined()

    await openWorkspaceTagsSubmenu(orcaPage, taggedId)
    const search = orcaPage.getByRole('textbox', { name: 'Find or create a tag…' })
    await search.pressSequentially('billing')
    await search.press('Enter')
    await expect(orcaPage.getByRole('menuitemcheckbox', { name: 'billing' })).toBeChecked()
    await closeMenus(orcaPage)
    await expect(worktreeRow(orcaPage, taggedId).getByLabel('Tags', { exact: true })).toContainText(
      'billing'
    )

    const derivedLabel = await orcaPage.evaluate((id) => {
      const state = window.__store!.getState()
      const worktree = Object.values(state.worktreesByRepo)
        .flat()
        .find((entry) => entry.id === id)
      const repo = state.repos.find((entry) => entry.id === worktree?.repoId)
      return repo?.path.replace(/\\/g, '/').split('/').filter(Boolean).at(-2) ?? null
    }, taggedId)
    expect(derivedLabel).not.toBeNull()

    await openTagFilter(orcaPage)
    await expect(filterRow(orcaPage, derivedLabel!)).toBeVisible()
    const billing = filterRow(orcaPage, 'billing')

    // Shown only: the untagged workspace disappears.
    await cycle(orcaPage, 'billing')
    await expect(billing).toHaveAttribute('data-tag-filter-state', 'show')
    await expect(billing).toHaveAccessibleName('billing: shown only')
    await expect(sidebarRow(orcaPage, untaggedId)).toHaveCount(0)
    await expect(sidebarRow(orcaPage, taggedId)).toBeVisible()

    // Hidden: the tagged workspace disappears instead.
    await cycle(orcaPage, 'billing')
    await expect(billing).toHaveAttribute('data-tag-filter-state', 'hide')
    await expect(sidebarRow(orcaPage, taggedId)).toHaveCount(0)
    await expect(sidebarRow(orcaPage, untaggedId)).toBeVisible()

    // No filter: both come back.
    await cycle(orcaPage, 'billing')
    await expect(billing).toHaveAttribute('data-tag-filter-state', 'neutral')
    await expect(sidebarRow(orcaPage, taggedId)).toBeVisible()
    await expect(sidebarRow(orcaPage, untaggedId)).toBeVisible()

    // No tag shown only: only the untagged workspace stays, despite its derived folder label.
    await cycle(orcaPage, '')
    await expect(sidebarRow(orcaPage, taggedId)).toHaveCount(0)
    await expect(sidebarRow(orcaPage, untaggedId)).toBeVisible()

    // Hiding the derived folder label hides both, whatever their manual tags.
    await cycle(orcaPage, '')
    await cycle(orcaPage, '')
    await cycle(orcaPage, derivedLabel!)
    await cycle(orcaPage, derivedLabel!)
    await expect(filterRow(orcaPage, derivedLabel!)).toHaveAttribute(
      'data-tag-filter-state',
      'hide'
    )
    await expect(sidebarRow(orcaPage, taggedId)).toHaveCount(0)
    await expect(sidebarRow(orcaPage, untaggedId)).toHaveCount(0)

    await orcaPage.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(sidebarRow(orcaPage, taggedId)).toBeVisible()
    await expect(sidebarRow(orcaPage, untaggedId)).toBeVisible()
  })
})
