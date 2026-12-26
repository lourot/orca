import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'
import { getOpenCodeStartupPromptSource } from './opencode-startup-prompt-source'
import {
  OPENCODE_STARTUP_PROMPT_BODY_ENV,
  OPENCODE_STARTUP_PROMPT_ENDPOINT_ENV,
  OPENCODE_STARTUP_PROMPT_NONCE_ENV,
  OPENCODE_STARTUP_PROMPT_SHA256_ENV
} from '../../../shared/agent-launch/startup/opencode-startup-prompt'

const PROMPT = 'Run the automation'
const CONFIGURED = { providerID: 'plugin-provider', id: 'configured-model' }
const BUILT_IN = { providerID: 'openai', id: 'remembered-model' }
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) {
    await cleanup()
  }
})

/** Loads the generated plugin against a fake OpenCode 2 TUI whose catalog the test controls. */
async function startPlugin(options: {
  models: { providerID: string; id: string }[]
  expiresIn: number
}) {
  const root = await mkdtemp(join(tmpdir(), 'orca-opencode-startup-prompt-'))
  cleanups.push(() => rm(root, { recursive: true, force: true }))
  const server: Server = createServer((_request, response) => {
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ allowed: true }))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())))
  const endpoint = join(root, 'endpoint.env')
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('claim stub has no TCP port')
  }
  await writeFile(
    endpoint,
    `ORCA_AGENT_HOOK_PORT=${address.port}\nORCA_AGENT_HOOK_TOKEN=t\nORCA_AGENT_HOOK_ENV=test\nORCA_AGENT_HOOK_VERSION=1\n`
  )
  const env = {
    [OPENCODE_STARTUP_PROMPT_SHA256_ENV]: createHash('sha256').update(PROMPT).digest('hex'),
    [OPENCODE_STARTUP_PROMPT_NONCE_ENV]: 'nonce',
    [OPENCODE_STARTUP_PROMPT_ENDPOINT_ENV]: endpoint,
    [OPENCODE_STARTUP_PROMPT_BODY_ENV]: PROMPT
  }
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value)
  }
  cleanups.push(() => {
    vi.unstubAllEnvs()
  })
  const file = join(root, 'plugin.mjs')
  await writeFile(file, getOpenCodeStartupPromptSource())
  const plugin = (await import(pathToFileURL(file).href)).default

  const submitted: string[] = []
  const editor = {
    traits: { owner: 'opencode', role: 'prompt', capture: ['tab'] },
    focused: true,
    plainText: '',
    insertText(text: string) {
      editor.plainText += text
    },
    on() {},
    off() {}
  }
  const memory = { settled: false, expiresAt: Date.now() + options.expiresIn }
  const location = { directory: root }
  const ctx = {
    app: { version: '2.4.6' },
    location,
    renderer: { keyInput: { on() {}, off() {} }, currentFocusedEditor: editor },
    keymap: { dispatch: (command: string) => submitted.push(`${command}:${editor.plainText}`) },
    storage: {
      memory: () => [memory, (update: (draft: typeof memory) => void) => update(memory)]
    },
    ui: { router: { current: () => ({ type: 'home' }) } },
    data: {
      location: {
        sync: async () => {},
        agent: { list: () => [{ id: 'build' }] },
        model: { list: () => options.models },
        config: {
          list: () => [
            { type: 'directory', path: root },
            {
              type: 'document',
              path: join(root, 'opencode.jsonc'),
              info: { model: { providerID: CONFIGURED.providerID, model: CONFIGURED.id } }
            }
          ]
        }
      }
    }
  }
  const dispose = await plugin.setup(ctx)
  cleanups.push(() => dispose())
  return { submitted }
}

it('submits the startup prompt only once the catalog lists the configured model', async () => {
  const models = [BUILT_IN]
  const { submitted } = await startPlugin({ models, expiresIn: 20_000 })

  await new Promise((resolve) => setTimeout(resolve, 600))
  expect(submitted).toEqual([])

  models.push(CONFIGURED)
  await vi.waitFor(() => expect(submitted).toEqual([`prompt.submit:${PROMPT}`]), {
    timeout: 3_000
  })
})

it('still submits the startup prompt when the configured model never reaches the catalog', async () => {
  const { submitted } = await startPlugin({ models: [BUILT_IN], expiresIn: 8_300 })

  await vi.waitFor(() => expect(submitted).toEqual([`prompt.submit:${PROMPT}`]), {
    timeout: 3_000
  })
})
