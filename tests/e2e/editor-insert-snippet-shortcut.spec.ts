import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { Page } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import { expect } from '@stablyai/playwright-test'
import { waitForActiveWorktree, waitForSessionReady } from './desktop/renderer-probes/store'
import {
  cleanupMarkdownFixture,
  createMarkdownFixture,
  getActiveWorktreeContext,
  openMarkdownFixture,
  waitForRichMarkdownEditor
} from './fork-helpers/markdown-ordered-list-exit'

// Synthetic VS Code snippet file: comments, trailing commas, scopes and a body with blank lines.
const SNIPPET_FILE = `{
  // Offered in Markdown only.
  "Empty todolist": {
    "scope": "markdown",
    "prefix": "todo",
    "body": ["## Todo", "", "* [ ] \${1:first}", "* [ ] $2", ""],
    "description": "Two open checkboxes",
  },
  "Shell greeting": { "scope": "shellscript", "prefix": "hi", "body": "echo hi" },
}
`

async function useSnippetFile(page: Page): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'orca-e2e-snippets-'))
  const snippetPath = path.join(directory, 'notes.code-snippets')
  await writeFile(snippetPath, SNIPPET_FILE)
  await page.evaluate(
    async (paths) => {
      await window.__store?.getState().updateSettings({ editorSnippetFiles: paths })
    },
    [snippetPath]
  )
  return directory
}

async function pickTodoSnippet(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Shift+U')
  const dialog = page.getByRole('dialog', { name: 'Insert Snippet' })
  await expect(dialog.getByRole('option', { name: /Empty todolist/ })).toBeVisible()
  // The shell-scoped snippet must not be offered in a Markdown file.
  await expect(dialog.getByRole('option', { name: /Shell greeting/ })).toHaveCount(0)
  await page.keyboard.type('todo')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
}

async function expectFocusInside(page: Page, selector: string): Promise<void> {
  await expect
    .poll(() => page.evaluate((sel) => !!document.activeElement?.closest(sel), selector))
    .toBe(true)
}

/** The tab's serialized document, which both editors write on every change. */
async function draftText(page: Page, filePath: string): Promise<string | undefined> {
  return page.evaluate((key) => window.__store?.getState().editorDrafts[key], filePath)
}

test.describe('Insert Snippet shortcut', () => {
  test.beforeEach(async ({ orcaPage }) => {
    await waitForSessionReady(orcaPage)
    await waitForActiveWorktree(orcaPage)
  })

  test('inserts a snippet as rich Markdown blocks in one undo step', async ({
    orcaPage
  }, testInfo) => {
    const context = await getActiveWorktreeContext(orcaPage)
    let filePath: string | null = null
    const snippetDirectory = await useSnippetFile(orcaPage)
    try {
      filePath = await createMarkdownFixture(
        context,
        'insert-snippet-rich',
        testInfo.workerIndex,
        'Intro paragraph.\n'
      )
      await openMarkdownFixture(orcaPage, context, filePath)
      const editor = await waitForRichMarkdownEditor(orcaPage)
      await editor.getByText('Intro paragraph.').click()
      await orcaPage.keyboard.press('End')

      await pickTodoSnippet(orcaPage)

      await expect(editor.locator('h2')).toHaveText('Todo')
      await expect(editor.locator('input[type="checkbox"]')).toHaveCount(2)
      await expect(editor.getByText('first', { exact: true })).toBeVisible()
      await expect(editor.getByText('Intro paragraph.')).toBeVisible()
      await expect
        .poll(() => draftText(orcaPage, filePath!))
        .toMatch(/## Todo\n\n[-*] \[ \] first\n[-*] \[ \] ?\n?/)
      await expectFocusInside(orcaPage, '.ProseMirror')

      await orcaPage.keyboard.press('ControlOrMeta+Z')
      await expect(editor.locator('h2')).toHaveCount(0)
      await expect(editor.locator('input[type="checkbox"]')).toHaveCount(0)
      await expect(editor.getByText('Intro paragraph.')).toBeVisible()
    } finally {
      await cleanupMarkdownFixture(filePath)
      await rm(snippetDirectory, { recursive: true, force: true })
    }
  })

  test('inserts a snippet with tab stops in the Monaco source editor, from the shortcut and the context menu', async ({
    orcaPage
  }, testInfo) => {
    const context = await getActiveWorktreeContext(orcaPage)
    let filePath: string | null = null
    const snippetDirectory = await useSnippetFile(orcaPage)
    try {
      filePath = await createMarkdownFixture(
        context,
        'insert-snippet-source',
        testInfo.workerIndex,
        'Intro\n'
      )
      await openMarkdownFixture(orcaPage, context, filePath)
      await waitForRichMarkdownEditor(orcaPage)
      await orcaPage.evaluate(() => {
        const state = window.__store?.getState()
        if (!state?.activeFileId) {
          throw new Error('No active editor file')
        }
        state.setMarkdownViewMode(state.activeFileId, 'source')
      })
      const monaco = orcaPage.locator('.monaco-editor').first()
      await expect(monaco).toBeVisible({ timeout: 25_000 })
      await monaco.click()
      await orcaPage.keyboard.press('ControlOrMeta+End')

      await monaco.click({ button: 'right' })
      // The item shows the effective binding (⇧⌘U on macOS, Ctrl+Shift+U elsewhere).
      const menuItem = orcaPage.getByRole('menuitem', { name: /^Insert Snippet \S*U$/ })
      // Headless Electron drops clicks on every Monaco menu item, built-in ones too; hovering
      // focuses the item as a real pointer does, and Enter activates it.
      await menuItem.hover()
      await orcaPage.keyboard.press('Enter')
      await expect(orcaPage.getByRole('dialog', { name: 'Insert Snippet' })).toBeVisible()
      await orcaPage.keyboard.press('Escape')
      await expect(orcaPage.getByRole('dialog', { name: 'Insert Snippet' })).toBeHidden()
      await expectFocusInside(orcaPage, '.monaco-editor')
      // The right-click may have moved the caret.
      await orcaPage.keyboard.press('ControlOrMeta+End')
      await orcaPage.keyboard.type('Z')
      await expect.poll(() => draftText(orcaPage, filePath!)).toBe('Intro\nZ')

      await pickTodoSnippet(orcaPage)
      await expectFocusInside(orcaPage, '.monaco-editor')
      // An open word-suggestion widget takes Tab and Shift+Tab, as in VS Code, so type no word
      // before either: quick suggestions only open on word characters.
      await orcaPage.keyboard.press('Tab')
      await orcaPage.keyboard.type('--')
      // Shift+Tab reselects the first placeholder, so typing replaces its default text.
      await orcaPage.keyboard.press('Shift+Tab')
      await orcaPage.keyboard.type('Buy milk')

      await expect
        .poll(() => draftText(orcaPage, filePath!))
        .toBe('Intro\nZ## Todo\n\n* [ ] Buy milk\n* [ ] --\n')

      // A remap re-registers the menu item with the new binding.
      await orcaPage.evaluate(() =>
        window.__store?.setState({ keybindings: { 'editor.insertSnippet': ['Mod+Alt+J'] } })
      )
      await monaco.click({ button: 'right' })
      await expect(orcaPage.getByRole('menuitem', { name: /^Insert Snippet \S*J$/ })).toBeVisible()
      await orcaPage.keyboard.press('Escape')
    } finally {
      await orcaPage.evaluate(() => window.__store?.setState({ keybindings: {} }))
      await cleanupMarkdownFixture(filePath)
      await rm(snippetDirectory, { recursive: true, force: true })
    }
  })
})
