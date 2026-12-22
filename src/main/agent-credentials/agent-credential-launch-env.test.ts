import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { _resetSecretStoreForTests, setSecretStore } from '../../shared/secure-storage/secret-store'

const REPO = 'repo-1'
const WORKTREE = `${REPO}::/Users/alice/acme/orca`
const VARIABLES = [
  { variable: 'GATEWAY_CLAUDE_KEY', agent: 'claude', sharedService: false },
  { variable: 'GATEWAY_CODEX_KEY', agent: 'codex', sharedService: false },
  { variable: 'GATEWAY_OPENCODE_KEY', agent: 'opencode', sharedService: true }
]
const ALL_NAMES = VARIABLES.map((entry) => entry.variable)

let userData = ''
let protectionGap: string | null = null

function installSecretStore(): void {
  setSecretStore({
    isEncryptionAvailable: () => true,
    describeProtectionGap: () => protectionGap,
    encryptString: (value) => Buffer.from(`sealed:${Buffer.from(value).toString('base64')}`),
    decryptString: (value) => {
      if (!value.toString().startsWith('sealed:')) {
        throw new Error('synthetic decrypt failure')
      }
      return Buffer.from(value.toString().slice(7), 'base64').toString()
    }
  })
}

async function load() {
  vi.resetModules()
  const appEnvironment = await import('../../shared/app-lifecycle/app-environment')
  appEnvironment.setAppEnvironment({
    getPath: () => userData,
    getAppPath: () => process.cwd(),
    getVersion: () => '0.0.0-test',
    isPackaged: () => false,
    onWillQuit: () => {},
    exit: () => {},
    getAppMetrics: () => []
  })
  return {
    store: await import('./agent-credential-store'),
    env: await import('./agent-credential-launch-env')
  }
}

/** A bound repo with Claude and OpenCode values set, Codex left empty. */
async function boundSetup() {
  const modules = await load()
  await modules.store.setAgentCredentialVariables(VARIABLES)
  const profileId = await modules.store.saveAgentCredentialProfile({
    name: 'Core',
    description: 'core'
  })
  await modules.store.setAgentCredentialValue(profileId, 'GATEWAY_CLAUDE_KEY', 'test-claude-1')
  await modules.store.setAgentCredentialValue(profileId, 'GATEWAY_OPENCODE_KEY', 'test-opencode-1')
  await modules.store.setRepoAgentCredentialBinding(REPO, profileId)
  return { ...modules, profileId }
}

const bindingsPath = (): string => join(userData, 'agent-credential-bindings.json')
const secretsPath = (): string => join(userData, 'agent-credentials.v1.bin')

describe('agent credential launch env', () => {
  beforeEach(() => {
    userData = mkdtempSync(join(tmpdir(), 'orca-agent-credentials-'))
    protectionGap = null
    installSecretStore()
  })

  afterEach(() => {
    _resetSecretStoreForTests()
    rmSync(userData, { recursive: true, force: true })
  })

  it('sets the bound profile values of a repository worktree and lists every managed name', async () => {
    const { env, profileId } = await boundSetup()
    const launch = env.agentCredentialLaunchEnv({
      workspaceId: WORKTREE,
      local: true,
      privateLaunchAgent: null
    })
    expect(launch.set).toEqual({ GATEWAY_CLAUDE_KEY: 'test-claude-1' })
    expect(launch.managedKeys).toEqual(ALL_NAMES)
    expect(launch.stamp.startsWith(`${profileId}:`)).toBe(true)
  })

  it('sets the shared-service variable only for that agent private launch', async () => {
    const { env } = await boundSetup()
    const launch = env.agentCredentialLaunchEnv({
      workspaceId: WORKTREE,
      local: true,
      privateLaunchAgent: 'opencode'
    })
    expect(launch.set).toEqual({
      GATEWAY_CLAUDE_KEY: 'test-claude-1',
      GATEWAY_OPENCODE_KEY: 'test-opencode-1'
    })
  })

  it.each([
    ['an unbound repository', 'other-repo::/Users/alice/acme/other', true],
    ['a folder workspace key', 'folder:abc', true],
    [
      'a folder workspace instance',
      `${WORKTREE}::workspace:00000000-0000-0000-0000-000000000000`,
      true
    ],
    ['a floating terminal', undefined, true],
    ['a bare repository id', REPO, true],
    ['a non-local host', WORKTREE, false]
  ])('closes %s: nothing set, every name deleted', async (_label, workspaceId, local) => {
    const { env } = await boundSetup()
    expect(
      env.agentCredentialLaunchEnv({ workspaceId, local, privateLaunchAgent: 'opencode' })
    ).toEqual({ set: {}, managedKeys: ALL_NAMES, stamp: 'closed' })
  })

  it('changes nothing while no variable is configured', async () => {
    const { env } = await load()
    expect(
      env.agentCredentialLaunchEnv({ workspaceId: WORKTREE, local: true, privateLaunchAgent: null })
    ).toEqual({ set: {}, managedKeys: [], stamp: 'closed' })
  })

  it('replaces ambient values and returns the names still to delete', async () => {
    const { env } = await boundSetup()
    const launch = env.agentCredentialLaunchEnv({
      workspaceId: WORKTREE,
      local: true,
      privateLaunchAgent: null
    })
    const target = { GATEWAY_CLAUDE_KEY: 'ambient', GATEWAY_CODEX_KEY: 'ambient', KEEP: '1' }
    expect(env.applyAgentCredentialLaunchEnv(target, launch)).toEqual([
      'GATEWAY_CODEX_KEY',
      'GATEWAY_OPENCODE_KEY'
    ])
    expect(target).toEqual({ GATEWAY_CLAUDE_KEY: 'test-claude-1', KEEP: '1' })
  })

  it('closes and refuses writes without protected storage', async () => {
    const { env, store } = await boundSetup()
    protectionGap = 'basic_text'
    expect(
      env.agentCredentialLaunchEnv({ workspaceId: WORKTREE, local: true, privateLaunchAgent: null })
        .set
    ).toEqual({})
    expect(store.getAgentCredentialsSnapshot().status).toBe('unavailable')
    await expect(store.saveAgentCredentialProfile({ name: 'X', description: '' })).rejects.toThrow()
  })

  it('closes on an undecryptable secrets file until it is reset', async () => {
    const { env, store } = await boundSetup()
    writeFileSync(secretsPath(), 'not-sealed')
    expect(
      env.agentCredentialLaunchEnv({ workspaceId: WORKTREE, local: true, privateLaunchAgent: null })
        .set
    ).toEqual({})
    expect(store.getAgentCredentialsSnapshot().status).toBe('unreadable')
    await expect(store.setRepoAgentCredentialBinding(REPO, null)).rejects.toThrow()
    await store.resetAgentCredentialSecrets()
    expect(store.getAgentCredentialsSnapshot().status).toBe('needs-approval')
  })

  it('closes on edited bindings until the owner approves them', async () => {
    const { env, store } = await boundSetup()
    const other = await store.saveAgentCredentialProfile({ name: 'Wide', description: '' })
    await store.setAgentCredentialValue(other, 'GATEWAY_CLAUDE_KEY', 'test-wide-1')
    const file = JSON.parse(readFileSync(bindingsPath(), 'utf8'))
    const payload = JSON.parse(file.payload)
    payload.bindings[REPO] = other
    writeFileSync(bindingsPath(), JSON.stringify({ ...file, payload: JSON.stringify(payload) }))
    const read = () =>
      env.agentCredentialLaunchEnv({ workspaceId: WORKTREE, local: true, privateLaunchAgent: null })
    expect(read().set).toEqual({})
    expect(read().managedKeys).toEqual(ALL_NAMES)
    expect(store.getAgentCredentialsSnapshot().status).toBe('needs-approval')
    await expect(store.setRepoAgentCredentialBinding(REPO, null)).rejects.toThrow()
    const review = store.getAgentCredentialsSnapshot().review
    expect(review?.unparseable).toBe(false)
    await expect(store.approveAgentCredentialBindings('hash-of-another-file')).rejects.toThrow()
    await store.approveAgentCredentialBindings(review?.payloadHash)
    expect(read().set).toEqual({ GATEWAY_CLAUDE_KEY: 'test-wide-1' })
  })

  it('closes on a replayed older signed bindings file', async () => {
    const { env, store } = await boundSetup()
    const older = readFileSync(bindingsPath())
    await store.setRepoAgentCredentialBinding(REPO, null)
    writeFileSync(bindingsPath(), older)
    expect(store.getAgentCredentialsSnapshot().status).toBe('needs-approval')
    expect(
      env.agentCredentialLaunchEnv({ workspaceId: WORKTREE, local: true, privateLaunchAgent: null })
        .set
    ).toEqual({})
  })

  it('closes on bindings signed by another machine key', async () => {
    const { env } = await boundSetup()
    const restored = readFileSync(bindingsPath())
    rmSync(secretsPath())
    const { store: fresh } = await load()
    writeFileSync(bindingsPath(), restored)
    expect(fresh.getAgentCredentialsSnapshot().status).toBe('needs-approval')
    expect(
      env.agentCredentialLaunchEnv({ workspaceId: WORKTREE, local: true, privateLaunchAgent: null })
        .set
    ).toEqual({})
  })

  it('moves the stamp when a value changes and drops bindings with their profile', async () => {
    const { env, store, profileId } = await boundSetup()
    const read = () =>
      env.agentCredentialLaunchEnv({ workspaceId: WORKTREE, local: true, privateLaunchAgent: null })
    const before = read().stamp
    await store.setAgentCredentialValue(profileId, 'GATEWAY_CODEX_KEY', 'test-codex-1')
    expect(read().stamp).not.toBe(before)
    await store.removeAgentCredentialProfile(profileId)
    expect(read()).toEqual({ set: {}, managedKeys: ALL_NAMES, stamp: 'closed' })
    expect(store.getAgentCredentialsSnapshot().bindings).toEqual({})
  })

  it('never exposes a value outside a launch selection or writes one in plain text', async () => {
    const { store } = await boundSetup()
    const snapshot = JSON.stringify(store.getAgentCredentialsSnapshot())
    expect(snapshot).not.toContain('test-claude-1')
    expect(snapshot).toContain('GATEWAY_CLAUDE_KEY')
    expect(readFileSync(bindingsPath(), 'utf8')).not.toContain('test-claude-1')
    expect(readFileSync(secretsPath(), 'utf8')).not.toContain('test-claude-1')
  })
})
