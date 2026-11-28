import { mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import { createRendererHmrReloadPlugin } from '../../config/build-plugins/renderer-hmr-reload'

const entry = `import { createRoot } from 'react-dom/client';
import { ProjectTreeGuides } from './guides';
import './style.css';
createRoot(document.getElementById('root')).render(<ProjectTreeGuides />);`
const before = `export const indent = 18;`
const after = `${before}\nexport function getFlushWorktreeCardActivityCenter() { return 40; }`
const oldView = `import { indent } from './indentation';
export function ProjectTreeGuides() { return <p>Tree {indent}</p> }`
const newView = `import { getFlushWorktreeCardActivityCenter } from './indentation';
export function ProjectTreeGuides() { return <p>Tree {getFlushWorktreeCardActivityCenter()}</p> }`

/** Starts the pinned bundled renderer protocol in a hidden Electron window and an owned profile. */
async function fixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'orca-bundled-hmr-')))
  let server: ViteDevServer | undefined
  let app: ElectronApplication | undefined
  const close = async () => {
    try {
      await app?.close()
    } finally {
      try {
        await server?.close()
      } finally {
        await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
      }
    }
  }
  try {
    await symlink(resolve('node_modules'), join(root, 'node_modules'), 'junction')
    await Promise.all([
      writeFile(join(root, 'package.json'), '{"type":"module"}\n'),
      writeFile(
        join(root, 'index.html'),
        '<div id="root"></div><script type="module" src="/entry.tsx"></script>\n'
      ),
      writeFile(join(root, 'entry.tsx'), entry),
      writeFile(join(root, 'indentation.ts'), before),
      writeFile(join(root, 'guides.tsx'), oldView),
      writeFile(join(root, 'style.css'), 'p { color: rgb(1, 2, 3); }\n'),
      writeFile(
        join(root, 'main.cjs'),
        `const { app, BrowserWindow } = require('electron');
app.setPath('userData', ${JSON.stringify(join(root, 'profile'))});
app.whenReady().then(() => {
  const window = new BrowserWindow({ show: false, width: 800, height: 600 });
  window.loadURL(process.env.ORCA_HMR_TEST_URL);
});\n`
      )
    ])
    for (const name of ['popout', 'space', 'web-index']) {
      await writeFile(
        join(root, `${name}.html`),
        `<div id="root"></div><script type="module" src="/${name}.tsx"></script>\n`
      )
      await writeFile(join(root, `${name}.tsx`), entry)
    }
    server = await createServer({
      root,
      configFile: false,
      logLevel: 'warn',
      plugins: [
        react(),
        ...(process.env.ORCA_TEST_DISABLE_HMR_GUARD === '1'
          ? []
          : [createRendererHmrReloadPlugin(root)])
      ],
      experimental: { bundledDev: true },
      server: { host: '127.0.0.1', port: 0 },
      build: {
        rollupOptions: {
          input: ['index', 'popout', 'space', 'web-index'].map((name) =>
            join(root, `${name}.html`)
          ),
          output: { strictExecutionOrder: true }
        }
      }
    })
    await server.listen()
    const address = server.httpServer?.address()
    if (!address || typeof address === 'string') {
      throw new Error('Missing HMR test server port')
    }
    const url = `http://127.0.0.1:${address.port}`
    app = await _electron.launch({
      args: [join(root, 'main.cjs')],
      env: {
        ...process.env,
        ELECTRON_RENDERER_URL: '',
        NODE_ENV_ELECTRON_VITE: '',
        ORCA_BACKGROUND_LAUNCH: '1',
        ORCA_HMR_TEST_URL: url
      }
    })
    const page = await app.firstWindow()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await expect(page.getByText('Tree 18', { exact: true })).toBeVisible()
    return {
      root,
      page,
      app,
      url,
      errors,
      edit: (name: string, source: string) => writeFile(join(root, name), `${source}\n`),
      close
    }
  } catch (error) {
    await close()
    throw error
  }
}

/** A window-local marker distinguishes Fast Refresh from a full renderer reload. */
async function markWindow(page: Page) {
  await page.evaluate(() => {
    document.documentElement.dataset.hmrMarker = 'retained'
  })
}

test('reloads changed exports before applying the patch, then retains ordinary Fast Refresh', async () => {
  const context = await fixture()
  try {
    await markWindow(context.page)
    await Promise.all([context.edit('indentation.ts', after), context.edit('guides.tsx', newView)])
    await expect(context.page.getByText('Tree 40', { exact: true })).toBeVisible()
    await expect(context.page.locator('html')).not.toHaveAttribute('data-hmr-marker')

    await markWindow(context.page)
    await context.edit('guides.tsx', newView.replace('Tree ', 'Updated tree '))
    await expect(context.page.getByText('Updated tree 40', { exact: true })).toBeVisible()
    await expect(context.page.locator('html')).toHaveAttribute('data-hmr-marker', 'retained')
    await context.edit('style.css', 'p { color: rgb(4, 5, 6); }')
    await expect(context.page.locator('p')).toHaveCSS('color', 'rgb(4, 5, 6)')
    await context.edit(
      'indentation.ts',
      `${after.replace('return 40', 'return 41')}\nexport interface TypeOnly { value: string }`
    )
    await expect(context.page.getByText('Updated tree 41', { exact: true })).toBeVisible()
    await expect(context.page.locator('html')).toHaveAttribute('data-hmr-marker', 'retained')
    expect(context.errors).toEqual([])
  } finally {
    await context.close()
  }
})

test('recovers after a failed structural build and keeps clients independent', async () => {
  const context = await fixture()
  try {
    await markWindow(context.page)
    await context.edit('guides.tsx', newView)
    await expect(context.page.locator('vite-error-overlay')).toHaveCount(1)
    await context.edit('indentation.ts', after)
    await expect(context.page.getByText('Tree 40', { exact: true })).toBeVisible()
    await expect(context.page.locator('vite-error-overlay')).toHaveCount(0)
    await expect(context.page.locator('html')).not.toHaveAttribute('data-hmr-marker')

    const secondWindow = await context.app.evaluate(async ({ BrowserWindow }, url) => {
      const window = new BrowserWindow({ show: false, width: 800, height: 600 })
      await window.loadURL(url)
      return window.id
    }, `${context.url}/popout.html`)
    const pages = context.app.windows()
    const second = pages.find((page) => page !== context.page)
    expect(secondWindow).toBeGreaterThan(0)
    if (!second) {
      throw new Error('Missing second hidden client')
    }
    await expect(second.getByText('Tree 40', { exact: true })).toBeVisible()
    await markWindow(context.page)
    await markWindow(second)
    await context.edit('guides.tsx', newView.replace('Tree ', 'Both trees '))
    for (const page of [context.page, second]) {
      await expect(page.getByText('Both trees 40', { exact: true })).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('data-hmr-marker', 'retained')
    }
    await context.edit('indentation.ts', `${after}\nexport const newExport = 1`)
    for (const page of [context.page, second]) {
      await expect(page.locator('html')).not.toHaveAttribute('data-hmr-marker')
      await expect(page.getByText('Both trees 40', { exact: true })).toBeVisible()
    }

    await context.edit('created.ts', 'export const value = 60')
    await context.edit(
      'guides.tsx',
      `import { value } from './created';
export function ProjectTreeGuides() { return <p>Created tree {value}</p> }`
    )
    for (const page of [context.page, second]) {
      await expect(page.getByText('Created tree 60', { exact: true })).toBeVisible()
      await markWindow(page)
    }
    await rm(join(context.root, 'created.ts'))
    await expect(context.page.locator('vite-error-overlay')).toHaveCount(1)
    await context.edit('created.ts', 'export const value = 80')
    for (const page of [context.page, second]) {
      await expect(page.locator('html')).not.toHaveAttribute('data-hmr-marker')
      await expect(page.getByText('Created tree 80', { exact: true })).toBeVisible()
    }
    await context.edit('created.cjs', 'module.exports = { value: 81 }')
    await context.edit(
      'guides.tsx',
      `import values from './created.cjs';
export function ProjectTreeGuides() { return <p>CommonJS tree {values.value}</p> }`
    )
    for (const page of [context.page, second]) {
      await expect(page.getByText('CommonJS tree 81', { exact: true })).toBeVisible()
      await markWindow(page)
    }
    await context.edit('created.cjs', 'module.exports = { value: 82 }')
    for (const page of [context.page, second]) {
      await expect(page.locator('html')).not.toHaveAttribute('data-hmr-marker')
      await expect(page.getByText('CommonJS tree 82', { exact: true })).toBeVisible()
    }
    expect(context.errors).toEqual([])
  } finally {
    await context.close()
  }
})
