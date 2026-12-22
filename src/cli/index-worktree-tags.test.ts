import { describe, expect, it, vi } from 'vitest'

const {
  callMock,
  runtimeClientConstructorMock,
  serveOrcaAppMock,
  getDefaultUserDataPathMock,
  addEnvironmentFromPairingCodeMock,
  listEnvironmentsMock,
  spawnMock
} = vi.hoisted(() => ({
  callMock: vi.fn(),
  runtimeClientConstructorMock: vi.fn(),
  serveOrcaAppMock: vi.fn(),
  getDefaultUserDataPathMock: vi.fn(() => '/tmp/orca-user-data'),
  addEnvironmentFromPairingCodeMock: vi.fn(),
  listEnvironmentsMock: vi.fn(),
  spawnMock: vi.fn()
}))

vi.mock('./runtime/client', async () => {
  const { createRuntimeClientModuleMock } = await import('./index-test-harness.js')
  return createRuntimeClientModuleMock({
    callMock,
    runtimeClientConstructorMock,
    serveOrcaAppMock,
    getDefaultUserDataPathMock
  })
})

vi.mock('./runtime/launch', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  serveOrcaApp: serveOrcaAppMock
}))

vi.mock('./runtime/profile/metadata', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getDefaultUserDataPath: getDefaultUserDataPathMock
}))

vi.mock('./runtime/pairing/environments', () => ({
  addEnvironmentFromPairingCode: addEnvironmentFromPairingCodeMock,
  listEnvironments: listEnvironmentsMock,
  removeEnvironment: vi.fn(),
  resolveEnvironment: vi.fn()
}))

vi.mock('child_process', async () => {
  const { createChildProcessModuleMock } = await import('./index-test-harness.js')
  return createChildProcessModuleMock(spawnMock)
})

import { main } from './index'
import { buildWorktree, okFixture } from './test-fixtures'
import { useWorktreeAwarenessEnvironment } from './index-test-harness'
import { WORKTREE_TAGS_RUNTIME_CAPABILITY } from '../shared/remote-runtime/protocol/worktree-runtime-capabilities'

const target = 'id:repo::/tmp/repo/feature'

function mockHost(capabilities: string[] = [WORKTREE_TAGS_RUNTIME_CAPABILITY]) {
  callMock.mockImplementation(async (method: string) =>
    method === 'status.get'
      ? okFixture('status', { capabilities })
      : okFixture('mutation', { worktree: buildWorktree('/tmp/repo/feature', 'feature') })
  )
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
}

function paramsOf(method: string): unknown {
  return callMock.mock.calls.find(([called]) => called === method)?.[1]
}

describe('orca worktree tag flags', () => {
  useWorktreeAwarenessEnvironment({
    callMock,
    serveOrcaAppMock,
    getDefaultUserDataPathMock,
    addEnvironmentFromPairingCodeMock,
    listEnvironmentsMock,
    spawnMock
  })

  it('set sends --tag and --untag as host-side edits, not a replacement', async () => {
    mockHost()
    await main(
      [
        'worktree',
        'set',
        '--worktree',
        target,
        '--tag',
        'api',
        '--tag',
        'API',
        '--untag',
        'Old',
        '--json'
      ],
      '/tmp/repo'
    )
    expect(paramsOf('worktree.set')).toMatchObject({
      worktree: target,
      addTags: ['api'],
      removeTags: ['Old']
    })
    expect(paramsOf('worktree.set')).not.toHaveProperty('tags')
  })

  it('set replaces the whole set with --tags and clears it with null', async () => {
    mockHost()
    await main(
      ['worktree', 'set', '--worktree', target, '--tags', ' web , api ,', '--json'],
      '/tmp/repo'
    )
    expect(paramsOf('worktree.set')).toMatchObject({ tags: ['web', 'api'] })

    callMock.mockClear()
    await main(['worktree', 'set', '--worktree', target, '--tags', 'null', '--json'], '/tmp/repo')
    expect(paramsOf('worktree.set')).toMatchObject({ tags: [] })
  })

  it('set refuses before writing when the host would silently drop tags', async () => {
    mockHost([])
    await main(['worktree', 'set', '--worktree', target, '--tag', 'api', '--json'], '/tmp/repo')
    expect(paramsOf('worktree.set')).toBeUndefined()
    expect(process.exitCode).toBe(1)
  })

  it('set sends no tag keys and skips the capability probe without tag flags', async () => {
    mockHost()
    await main(['worktree', 'set', '--worktree', target, '--comment', 'x', '--json'], '/tmp/repo')
    expect(paramsOf('status.get')).toBeUndefined()
    expect(callMock).not.toHaveBeenCalledWith('status.get')
    expect(paramsOf('worktree.set')).not.toHaveProperty('tags')
    expect(paramsOf('worktree.set')).not.toHaveProperty('addTags')
  })

  it('create labels the new workspace with repeated --tag', async () => {
    mockHost()
    await main(
      [
        'worktree',
        'create',
        '--repo',
        'id:repo',
        '--name',
        'task',
        '--no-parent',
        '--tag',
        'billing',
        '--tag',
        'Billing',
        '--tag',
        'api',
        '--json'
      ],
      '/tmp/repo'
    )
    expect(paramsOf('worktree.create')).toMatchObject({ tags: ['billing', 'api'] })
  })

  it('create refuses before creating when the host would silently drop tags', async () => {
    mockHost([])
    await main(
      [
        'worktree',
        'create',
        '--repo',
        'id:repo',
        '--name',
        'task',
        '--no-parent',
        '--tag',
        'api',
        '--json'
      ],
      '/tmp/repo'
    )
    expect(paramsOf('worktree.create')).toBeUndefined()
    expect(process.exitCode).toBe(1)
  })
})
