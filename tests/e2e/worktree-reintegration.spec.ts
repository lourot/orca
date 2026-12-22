import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from './desktop/electron-fixtures/orca-app'
import { expect } from '@stablyai/playwright-test'
import { waitForSessionReady } from './desktop/renderer-probes/store'
import { openSourceControlForWorktree } from './fork-helpers/worktree-registration'
import { worktreeRow } from './workspaces/sidebar/worktree-row-locators'

test('reintegrates through the child menu and reports a rolled-back conflict', async ({
  orcaPage,
  testRepoPath
}, testInfo) => {
  const root = mkdtempSync(join(tmpdir(), 'orca-reintegration-e2e-'))
  const child = join(root, 'child')
  const parent = join(root, 'parent')
  const suffix = root.split(/[/\\]/).at(-1)
  const childBranch = `test/child-${suffix}`
  const parentBranch = `test/parent-${suffix}`
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const tip = (cwd: string) => git(cwd, 'rev-parse', 'HEAD')
  const commit = (cwd: string, filename: string, contents: string) => {
    writeFileSync(join(cwd, filename), contents)
    git(cwd, 'add', '--', filename)
    git(cwd, 'commit', '-qm', 'Fixture change')
  }
  try {
    git(testRepoPath, 'worktree', 'add', '-qb', parentBranch, parent)
    git(testRepoPath, 'worktree', 'add', '-qb', childBranch, child)
    commit(parent, 'parent.txt', 'parent change')
    commit(child, 'child.txt', 'child change')
    await waitForSessionReady(orcaPage)
    await openSourceControlForWorktree(orcaPage, testRepoPath, child)
    const childId = await orcaPage.evaluate(async (branch) => {
      const state = window.__store!.getState()
      const id = state.activeWorktreeId
      if (!id) {
        throw new Error('Child worktree did not activate')
      }
      await state.updateWorktreeMeta(id, { baseRef: branch })
      return id
    }, parentBranch)
    const trackingRef = `refs/remotes/${parentBranch}`
    git(testRepoPath, 'update-ref', trackingRef, tip(parent))
    try {
      expect(
        await orcaPage.evaluate((id) => window.api.git.prepareWorktreeReintegration?.(id), childId)
      ).toBeNull()
    } finally {
      git(testRepoPath, 'update-ref', '-d', trackingRef)
    }

    const openConfirmation = async (useKeyboard: boolean) => {
      await worktreeRow(orcaPage, childId).click({ button: 'right' })
      const item = orcaPage.getByRole('menuitem', { name: 'Rebase and merge into parent…' })
      await expect(item).toBeVisible()
      await (useKeyboard ? item.press('Enter') : item.click())
      const dialog = orcaPage.getByRole('dialog', { name: 'Rebase and merge into parent' })
      await expect(dialog).toContainText(childBranch)
      await expect(dialog).toContainText(parentBranch)
      return dialog
    }

    const dialog = await openConfirmation(true)
    await testInfo.attach('confirmation', {
      body: await dialog.screenshot(),
      contentType: 'image/png'
    })
    await dialog.getByRole('button', { name: 'Rebase and merge' }).click()
    await expect(orcaPage.getByText('Both worktrees are up to date')).toBeVisible()
    expect(tip(parent)).toBe(tip(child))

    commit(parent, 'child.txt', 'parent version')
    commit(child, 'child.txt', 'child version')
    const original = [tip(parent), tip(child)]
    await (await openConfirmation(false)).getByRole('button', { name: 'Rebase and merge' }).click()
    const error = orcaPage.getByText('Rebase failed. The child was restored.')
    await expect(error).toBeVisible()
    await testInfo.attach('rebase-error', {
      body: await error.screenshot(),
      contentType: 'image/png'
    })
    expect([tip(parent), tip(child)]).toEqual(original)
  } finally {
    for (const [checkout, branch] of [
      [child, childBranch],
      [parent, parentBranch]
    ]) {
      try {
        git(testRepoPath, 'worktree', 'remove', '--force', checkout)
        git(testRepoPath, 'branch', '-D', branch)
      } catch {
        // Preserve the first test failure if setup created only one checkout.
      }
    }
    rmSync(root, { recursive: true, force: true })
  }
})
