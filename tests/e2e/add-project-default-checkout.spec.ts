import { openSidebarProjectDialog } from './helpers/sidebar-project-dialog'
import { execFileSync } from 'node:child_process'
import { mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test, expect } from './helpers/orca-app'
import { runProcess } from '@orca/process-host'
import { waitForSessionReady } from './helpers/store'

const tempRoots: string[] = []

async function createCloneFixture(): Promise<{
  sourcePath: string
  destinationParent: string
}> {
  // Canonicalize macOS /var → /private/var like git does when registering repo.path.
  const rootPath = realpathSync(
    await mkdtemp(path.join(os.tmpdir(), 'orca-e2e-add-project-clone-'))
  )
  tempRoots.push(rootPath)

  const sourcePath = path.join(rootPath, 'default-checkout-source')
  // Clone through a symlinked parent: git reports the resolved path, which must still be the project's own checkout.
  const destinationParent = path.join(rootPath, 'clones-link')

  mkdirSync(sourcePath, { recursive: true })
  mkdirSync(path.join(rootPath, 'clones'), { recursive: true })
  symlinkSync(path.join(rootPath, 'clones'), destinationParent, 'junction')
  execFileSync('git', ['init'], { cwd: sourcePath, stdio: 'pipe' })
  execFileSync('git', ['config', 'user.email', 'e2e@test.local'], {
    cwd: sourcePath,
    stdio: 'pipe'
  })
  execFileSync('git', ['config', 'user.name', 'E2E Test'], { cwd: sourcePath, stdio: 'pipe' })
  writeFileSync(path.join(sourcePath, 'README.md'), '# Default checkout source\n')
  execFileSync('git', ['add', 'README.md'], { cwd: sourcePath, stdio: 'pipe' })
  execFileSync('git', ['commit', '-m', 'Initial commit'], { cwd: sourcePath, stdio: 'pipe' })
  execFileSync('git', ['branch', '-M', 'main'], { cwd: sourcePath, stdio: 'pipe' })

  return { sourcePath, destinationParent }
}

async function createLinkedWorktreeFixture(): Promise<{
  mainPath: string
  siblingPath: string
}> {
  // Canonicalize the main checkout path like git does on macOS /var symlinks.
  const rootPath = realpathSync(
    await mkdtemp(path.join(os.tmpdir(), 'orca-e2e-add-project-linked-'))
  )
  tempRoots.push(rootPath)

  const mainPath = path.join(rootPath, 'linked-source')
  const siblingPath = path.join(rootPath, 'linked-feature')

  mkdirSync(mainPath, { recursive: true })
  execFileSync('git', ['init'], { cwd: mainPath, stdio: 'pipe' })
  execFileSync('git', ['config', 'user.email', 'e2e@test.local'], {
    cwd: mainPath,
    stdio: 'pipe'
  })
  execFileSync('git', ['config', 'user.name', 'E2E Test'], { cwd: mainPath, stdio: 'pipe' })
  writeFileSync(path.join(mainPath, 'README.md'), '# Linked source\n')
  execFileSync('git', ['add', 'README.md'], { cwd: mainPath, stdio: 'pipe' })
  execFileSync('git', ['commit', '-m', 'Initial commit'], { cwd: mainPath, stdio: 'pipe' })
  execFileSync('git', ['branch', '-M', 'main'], { cwd: mainPath, stdio: 'pipe' })
  execFileSync('git', ['worktree', 'add', '-b', 'feature', siblingPath], {
    cwd: mainPath,
    stdio: 'pipe'
  })

  return { mainPath, siblingPath }
}

test.afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

test.describe('Add project default checkout', () => {
  test('reviews and persists the Browse folder base before opening the project', async ({
    electronApp,
    orcaPage
  }, testInfo) => {
    await waitForSessionReady(orcaPage)
    const fixture = await createLinkedWorktreeFixture()
    await electronApp.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked], bookmarks: [] })
    }, fixture.mainPath)
    await openSidebarProjectDialog(orcaPage)
    await orcaPage.getByRole('button', { name: /Browse folder/i }).click()
    const review = orcaPage.getByRole('dialog', { name: 'Default worktree base', exact: true })
    await expect(review).toBeVisible()
    await expect(review.getByText('main', { exact: true })).toBeVisible()
    for (const theme of ['light', 'dark'] as const) {
      await orcaPage.evaluate(
        (theme) => window.__store!.getState().updateSettings({ theme }),
        theme
      )
      await expect(orcaPage.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /light/)
      await review.screenshot({ path: testInfo.outputPath(`base-review-${theme}.png`) })
    }
    await orcaPage.setViewportSize({ width: 430, height: 800 })
    await review.screenshot({ path: testInfo.outputPath('base-review-narrow.png') })
    const search = review.getByRole('textbox', { name: 'Search branches' })
    await search.fill('no-such-branch')
    await expect(review.getByText('No matching branches found.')).toBeVisible()
    await review.screenshot({ path: testInfo.outputPath('base-review-empty.png') })
    await search.fill('feature')
    const feature = review.getByRole('button', { name: 'feature', exact: true })
    await expect(feature).toBeVisible()
    await review.screenshot({ path: testInfo.outputPath('base-review-results.png') })
    await feature.click()
    await orcaPage.evaluate(() => {
      const store = window.__store!
      const update = store.getState().updateRepo
      store.setState({
        updateRepo: async () => {
          store.setState({ updateRepo: update })
          return false
        }
      })
    })
    await review.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(review.getByRole('alert')).toBeVisible()
    await review.screenshot({ path: testInfo.outputPath('base-review-save-error.png') })
    await review.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(review).toBeHidden()
    await expect
      .poll(() =>
        orcaPage.evaluate(async (repoPath) => {
          const repos = await window.api.repos.list()
          return repos.find((repo) => repo.path === repoPath)?.worktreeBaseRef
        }, fixture.mainPath)
      )
      .toBe('feature')
    const branch = await runProcess({
      program: 'git',
      args: ['branch', '--show-current'],
      cwd: fixture.mainPath
    })
    expect(branch.code, branch.stderr).toBe(0)
    expect(branch.stdout.trim()).toBe('main')
  })

  test('clones a repo and opens the default checkout without the setup-choice modal', async ({
    orcaPage
  }) => {
    await waitForSessionReady(orcaPage)
    const fixture = await createCloneFixture()

    await openSidebarProjectDialog(orcaPage)
    const addDialog = orcaPage.getByRole('dialog', { name: /Add a project/i })
    await expect(addDialog).toBeVisible()
    await addDialog.getByRole('button', { name: /Clone from URL/i }).click()

    const cloneDialog = orcaPage.getByRole('dialog', { name: /Clone from URL/i })
    await expect(cloneDialog).toBeVisible()
    await cloneDialog.getByPlaceholder('https://github.com/user/repo.git').fill(fixture.sourcePath)
    await cloneDialog.getByPlaceholder('/path/to/destination').fill(fixture.destinationParent)
    await cloneDialog.getByRole('button', { name: /^Clone$/ }).click()

    await expect(orcaPage.getByRole('dialog', { name: /Repo added/i })).toBeHidden()
    await expect(orcaPage.getByText('Use existing worktrees')).toBeHidden()
    await expect(orcaPage.getByText('Create a new worktree')).toBeHidden()

    await expect
      .poll(
        () =>
          orcaPage.evaluate((cloneName) => {
            const state = window.__store?.getState()
            if (!state) {
              return null
            }
            const repo = state.repos.find((candidate) => candidate.displayName === cloneName)
            if (!repo) {
              return null
            }
            const worktrees = state.worktreesByRepo[repo.id] ?? []
            const defaultCheckout = worktrees.find((worktree) => worktree.isMainWorktree)
            const normalizedDefaultCheckoutPath = defaultCheckout?.path.replace(/\\/g, '/') ?? null
            return {
              activeCheckoutIsDefault: state.activeWorktreeId === defaultCheckout?.id,
              defaultCheckoutLooksCloned:
                normalizedDefaultCheckoutPath?.endsWith(`/clones/${cloneName}`) ?? false,
              oldSetupModalOpen: state.activeModal === 'project-added'
            }
          }, path.basename(fixture.sourcePath)),
        {
          timeout: 30_000,
          message: 'cloned repo default checkout was not opened'
        }
      )
      .toEqual({
        activeCheckoutIsDefault: true,
        defaultCheckoutLooksCloned: true,
        oldSetupModalOpen: false
      })
    await expect(orcaPage.getByText(/discovered worktree/)).toHaveCount(0)
  })

  test('keeps sibling git worktrees hidden when opening the default checkout', async ({
    orcaPage
  }) => {
    await waitForSessionReady(orcaPage)
    const fixture = await createLinkedWorktreeFixture()

    await orcaPage.evaluate((folderPath) => {
      window.__store?.getState().openModal('confirm-add-project-from-folder', { folderPath })
    }, fixture.mainPath)
    const addProjectDialog = orcaPage.getByRole('dialog', { name: /^Add Project$/i })
    await expect(addProjectDialog).toBeVisible()
    await addProjectDialog.getByRole('button', { name: /^Add Project$/ }).click()

    await expect(addProjectDialog).toBeHidden()
    await expect(orcaPage.getByRole('dialog', { name: /Repo added/i })).toBeHidden()
    await expect(orcaPage.getByText('Use existing worktrees')).toBeHidden()

    await expect
      .poll(
        () =>
          orcaPage.evaluate((mainPath) => {
            const state = window.__store?.getState()
            if (!state) {
              return null
            }
            const repo = state.repos.find((candidate) => candidate.path === mainPath)
            if (!repo) {
              return null
            }
            const worktrees = state.worktreesByRepo[repo.id] ?? []
            const defaultCheckout = worktrees.find((worktree) => worktree.isMainWorktree)
            return {
              activeCheckoutIsDefault: state.activeWorktreeId === defaultCheckout?.id,
              linkedRepoVisibility: repo.externalWorktreeVisibility,
              visibleBranches: worktrees.map((worktree) => worktree.branch).sort(),
              visibleCount: worktrees.length
            }
          }, fixture.mainPath),
        {
          timeout: 30_000,
          message: 'default checkout did not open with sibling worktrees hidden'
        }
      )
      .toEqual({
        activeCheckoutIsDefault: true,
        linkedRepoVisibility: undefined,
        visibleBranches: ['refs/heads/main'],
        visibleCount: 1
      })
    await expect(orcaPage.getByText('Hiding 1 discovered worktree')).toBeVisible()
  })
})
