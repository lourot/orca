/**
 * The sidebar's "Filter projects, tags and workspaces" field narrows the real list as you type, and clearing
 * it restores the list with its collapse state. E2E because the header text it matches is built
 * by the grouped sidebar, and only the rendered list proves the two agree.
 */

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
import { openSidebarWorkspaceComposer } from './workspaces/sidebar/sidebar-project-dialog'

// Why scoped: the active workspace's id also appears outside the sidebar.
function sidebarRow(page: Page, worktreeId: string) {
  return page.locator('[data-worktree-sidebar]').locator(`[data-worktree-id="${worktreeId}"]`)
}

async function tagWorkspace(page: Page, worktreeId: string, tag: string): Promise<void> {
  await worktreeRow(page, worktreeId).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Tags' }).click()
  const search = page.getByRole('textbox', { name: 'Find or create a tag…' })
  await search.pressSequentially(tag)
  await search.press('Enter')
  await expect(page.getByRole('menuitemcheckbox', { name: tag })).toBeChecked()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
}

test.describe('Sidebar project query', () => {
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

  test('narrows by project header or tag as you type, and Esc restores the list', async ({
    orcaPage
  }) => {
    const [taggedId, untaggedId] = await getAllWorktreeIds(orcaPage)
    expect(untaggedId).toBeDefined()
    const project = await orcaPage.evaluate((id) => {
      const state = window.__store!.getState()
      state.setGroupBy('repo')
      const worktree = Object.values(state.worktreesByRepo)
        .flat()
        .find((entry) => entry.id === id)
      const repo = state.repos.find((entry) => entry.id === worktree?.repoId)
      const parent = repo?.path.replace(/\\/g, '/').split('/').filter(Boolean).at(-2)
      return repo && parent ? { repoId: repo.id, parent, name: repo.displayName } : null
    }, taggedId)
    expect(project).not.toBeNull()
    await tagWorkspace(orcaPage, taggedId, 'billing')

    const field = orcaPage.getByRole('textbox', { name: 'Filter projects, tags and workspaces' })

    // Reachable by keyboard: the next Tab stop after the header's last action.
    await orcaPage
      .locator('[data-sidebar-header-actions]')
      .getByRole('button', { name: 'New workspace' })
      .focus()
    await orcaPage.keyboard.press('Tab')
    await expect(field).toBeFocused()

    // A substring spanning the header's slash keeps the whole project.
    await field.fill(`${project!.parent.slice(-3)}/${project!.name.slice(0, 2)}`.toUpperCase())
    await expect(sidebarRow(orcaPage, taggedId)).toBeVisible()
    await expect(sidebarRow(orcaPage, untaggedId)).toBeVisible()

    // A tag substring keeps only the tagged workspace.
    await field.fill('bill')
    await expect(sidebarRow(orcaPage, untaggedId)).toHaveCount(0)
    await expect(sidebarRow(orcaPage, taggedId)).toBeVisible()

    // No match empties the list, but the field stays to edit.
    await field.fill('no-project-has-this-name')
    await expect(sidebarRow(orcaPage, taggedId)).toHaveCount(0)
    await expect(field).toBeVisible()

    await field.press('Escape')
    await expect(field).toHaveValue('')
    await expect(sidebarRow(orcaPage, taggedId)).toBeVisible()
    await expect(sidebarRow(orcaPage, untaggedId)).toBeVisible()

    // Collapse the project, filter, clear: the project is still collapsed.
    const groupKey = await orcaPage.evaluate(async (repoId) => {
      const store = window.__store!
      const setup = store.getState().projectHostSetups.find((entry) => entry.repoId === repoId)
      const key = `project:${setup?.projectId ?? repoId}`
      await window.api.ui.set({ groupBy: 'repo', collapsedGroups: [key] })
      store.setState({ collapsedGroups: new Set([key]) })
      return key
    }, project!.repoId)
    await expect(sidebarRow(orcaPage, untaggedId)).toBeHidden()
    await field.fill(project!.name)
    await field.press('Escape')
    await field.press('Escape')
    await expect(field).toHaveValue('')
    expect(
      await orcaPage.evaluate(() => [...window.__store!.getState().collapsedGroups])
    ).toContain(groupKey)
    await expect(sidebarRow(orcaPage, untaggedId)).toBeHidden()
  })

  test('an "or" field appears while filtering and keeps rows matching either text', async ({
    orcaPage
  }) => {
    const [taggedId, otherId] = await getAllWorktreeIds(orcaPage)
    expect(otherId).toBeDefined()
    await tagWorkspace(orcaPage, taggedId, 'billing')
    await tagWorkspace(orcaPage, otherId, 'payroll')
    const field = orcaPage.getByRole('textbox', { name: 'Filter projects, tags and workspaces' })
    const orField = orcaPage.getByRole('textbox', { name: 'Or match…' })

    await expect(orField).toHaveCount(0)
    await field.fill('bill')
    await expect(orField).toBeVisible()
    await expect(sidebarRow(orcaPage, otherId)).toHaveCount(0)

    await orField.fill('pay roll')
    await expect(sidebarRow(orcaPage, taggedId)).toBeVisible()
    await expect(sidebarRow(orcaPage, otherId)).toBeVisible()

    // Emptying the first field leaves the second in place, still filtering.
    await field.fill('')
    await expect(orField).toHaveValue('pay roll')
    await expect(sidebarRow(orcaPage, taggedId)).toHaveCount(0)
    await expect(sidebarRow(orcaPage, otherId)).toBeVisible()

    await orField.press('Escape')
    await expect(orField).toHaveCount(0)
    await expect(sidebarRow(orcaPage, taggedId)).toBeVisible()
  })

  test('creating a worktree tagged with the query keeps it; an untagged one clears it', async ({
    orcaPage
  }) => {
    await orcaPage.evaluate(() => {
      const store = window.__store!
      const state = store.getState()
      store.setState({ settings: { ...state.settings!, defaultTuiAgent: 'blank' } })
    })
    const field = orcaPage.getByRole('textbox', { name: 'Filter projects, tags and workspaces' })

    async function createWorktree(name: string, tag: string | null): Promise<string> {
      await openSidebarWorkspaceComposer(orcaPage)
      const dialog = orcaPage.getByRole('dialog', { name: /Create (Workspace|Worktree)/i })
      await dialog.locator('[data-workspace-name-input="true"]').fill(name)
      if (tag) {
        const tags = dialog.getByPlaceholder('Add a tag and press Enter')
        await tags.fill(tag)
        await tags.press('Enter')
        await expect(dialog.getByRole('button', { name: `Remove tag ${tag}` })).toBeVisible()
      }
      await dialog.getByRole('button', { name: /^Create/ }).click()
      await expect(dialog).toBeHidden()
      let id: string | null = null
      // Activated, not just listed: the filter lift runs on activation.
      await expect
        .poll(async () => {
          id = await orcaPage.evaluate((displayName) => {
            const state = window.__store!.getState()
            const created = state.allWorktrees().find((entry) => entry.displayName === displayName)
            return created && state.activeWorktreeId === created.id ? created.id : null
          }, name)
          return id
        })
        .not.toBeNull()
      return id!
    }

    await field.fill('billing')
    const taggedId = await createWorktree('query-kept-on-create', 'billing')
    await expect(field).toHaveValue('billing')
    await expect(sidebarRow(orcaPage, taggedId)).toBeVisible()

    // A new worktree the query would hide still lifts it, so the user sees what they created.
    const untaggedId = await createWorktree('query-cleared-on-create', null)
    await expect(field).toHaveValue('')
    await expect(sidebarRow(orcaPage, untaggedId)).toBeVisible()
  })
})
