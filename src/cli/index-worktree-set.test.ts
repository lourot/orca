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
  removeEnvironment: vi.fn(),
  resolveEnvironment: vi.fn()
}))

vi.mock('../shared/remote-runtime/host-store/runtime-environment-store', () => ({
  listEnvironments: listEnvironmentsMock
}))

vi.mock('child_process', async () => {
  const { createChildProcessModuleMock } = await import('./index-test-harness.js')
  return createChildProcessModuleMock(spawnMock)
})

import { main } from './index'
import { buildWorktree, okFixture, queueFixtures } from './test-fixtures'
import { useWorktreeAwarenessEnvironment } from './index-test-harness'

describe('orca cli worktree set base ref', () => {
  useWorktreeAwarenessEnvironment({
    callMock,
    serveOrcaAppMock,
    getDefaultUserDataPathMock,
    addEnvironmentFromPairingCodeMock,
    listEnvironmentsMock,
    spawnMock
  })

  it('validates a base ref on the worktree host before setting it, and clears with --no-base-ref', async () => {
    const child = 'id:repo::/tmp/repo/child'
    const shown = { worktree: buildWorktree('/tmp/repo/child', 'feature/child') }
    queueFixtures(
      callMock,
      okFixture('req_compare', { summary: { status: 'ready', baseOid: 'abc123' }, entries: [] }),
      okFixture('req_set', shown),
      okFixture('req_clear', shown)
    )
    vi.spyOn(console, 'log').mockImplementation(() => {})

    await main(
      ['worktree', 'set', '--worktree', child, '--base-ref', 'feature/api', '--json'],
      '/tmp/repo'
    )
    await main(['worktree', 'set', '--worktree', child, '--no-base-ref', '--json'], '/tmp/repo')

    expect(callMock.mock.calls.map(([method, params]) => [method, params.baseRef])).toEqual([
      ['git.branchCompare', 'feature/api'],
      ['worktree.set', 'feature/api'],
      ['worktree.set', null]
    ])
  })

  it.each([
    [
      'an unresolvable base ref',
      ['--base-ref', 'gone'],
      "does not resolve in this worktree's repository",
      ['git.branchCompare']
    ],
    [
      'a base ref that only fails to resolve on an unborn HEAD',
      ['--base-ref', 'gone'],
      "does not resolve in this worktree's repository",
      ['git.branchCompare'],
      'unborn-head'
    ],
    [
      'both base ref flags',
      ['--base-ref', 'feature/api', '--no-base-ref'],
      'Choose either --base-ref or --no-base-ref, not both.',
      []
    ]
  ])(
    'rejects %s without writing',
    async (_case, extraArgs, message, calledMethods, status = 'invalid-base') => {
      queueFixtures(
        callMock,
        okFixture('req_compare', { summary: { status, baseOid: null }, entries: [] })
      )
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const priorExitCode = process.exitCode

      await main(
        ['worktree', 'set', '--worktree', 'id:repo::/tmp/repo/child', ...extraArgs, '--json'],
        '/tmp/repo'
      )

      expect(callMock.mock.calls.map(([method]) => method)).toEqual(calledMethods)
      expect([...logSpy.mock.calls, ...errSpy.mock.calls].flat().join('\n')).toContain(message)
      expect(process.exitCode).toBe(1)
      process.exitCode = priorExitCode
    }
  )
})
