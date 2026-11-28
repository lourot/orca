import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as RuntimeTypes from '../runtime/types'

const callMock = vi.fn()

vi.mock('../runtime/types', () => {
  class RuntimeClientError extends Error {
    readonly code: string

    constructor(code: string, message: string) {
      super(message)
      this.code = code
    }
  }

  class RuntimeRpcFailureError extends RuntimeClientError {
    readonly response: unknown

    constructor(response: unknown) {
      super('runtime_error', 'runtime_error')
      this.response = response
    }
  }

  return { RuntimeClientError, RuntimeRpcFailureError }
})

vi.mock('../runtime-client', async () => {
  class RuntimeClient {
    call = callMock
    userDataPath = '/tmp/orca-dev-profile'
    getCliStatus = vi.fn()
    openOrca = vi.fn()
  }

  const { RuntimeClientError, RuntimeRpcFailureError } =
    await vi.importMock<typeof RuntimeTypes>('../runtime/types')

  return {
    RuntimeClient,
    RuntimeClientError,
    RuntimeRpcFailureError
  }
})

import { main } from '../index'
import { buildWorktree, okFixture, queueFixtures, worktreeListFixture } from '../test-fixtures'
describe("orca cli browser targeting from the calling terminal's workspace", () => {
  beforeEach(() => {
    callMock.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it("creates a tab in the calling terminal's worktree when cwd is outside every worktree", async () => {
    const caller = buildWorktree('/tmp/repo/caller', 'caller')
    queueFixtures(
      callMock,
      worktreeListFixture([caller, buildWorktree('/tmp/repo/other', 'other')]),
      okFixture('req_tab_create', { browserPageId: 'page-1' })
    )
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('ORCA_WORKTREE_ID', caller.id)

    await main(['tab', 'create', '--url', 'https://example.com', '--json'], '/tmp/scratch')

    expect(callMock).toHaveBeenLastCalledWith(
      'browser.tabCreate',
      { url: 'https://example.com', worktree: `id:${caller.id}` },
      { timeoutMs: 60_000 }
    )
  })

  it("names the calling terminal's host when its worktree id exists on two hosts", async () => {
    const caller = { ...buildWorktree('/tmp/repo/caller', 'caller'), identity: { key: 'wt:local' } }
    const sshTwin = { ...caller, hostId: 'ssh:host-a' as const, identity: { key: 'wt:ssh' } }
    queueFixtures(
      callMock,
      worktreeListFixture([sshTwin, caller]),
      okFixture('req_tab_create', { browserPageId: 'page-1' })
    )
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('ORCA_WORKTREE_ID', caller.id)

    await main(['tab', 'create', '--url', 'https://example.com', '--json'], '/tmp/scratch')

    expect(callMock).toHaveBeenLastCalledWith(
      'browser.tabCreate',
      { url: 'https://example.com', worktree: 'identity:wt:local' },
      { timeoutMs: 60_000 }
    )
  })

  it("refuses instead of using the focused worktree when the terminal's worktree is gone", async () => {
    queueFixtures(callMock, worktreeListFixture([buildWorktree('/tmp/repo/other', 'other')]))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('ORCA_WORKTREE_ID', 'repo::/tmp/repo/deleted')

    await main(['tab', 'create', '--url', 'https://example.com'], '/tmp/scratch')

    expect(callMock).not.toHaveBeenCalledWith(
      'browser.tabCreate',
      expect.anything(),
      expect.anything()
    )
    expect(errorSpy).toHaveBeenCalledWith(
      "This terminal's workspace repo::/tmp/repo/deleted is not listed by Orca on this host. Run the command from a workspace directory or pass --worktree <selector> (or all) where the command accepts it."
    )
  })

  it('keeps the runtime default for the floating terminal, which has no workspace row', async () => {
    queueFixtures(
      callMock,
      worktreeListFixture([buildWorktree('/tmp/repo/other', 'other')]),
      okFixture('req_tab_create', { browserPageId: 'page-1' })
    )
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('ORCA_WORKTREE_ID', 'global-floating-terminal')

    await main(['tab', 'create', '--url', 'https://example.com', '--json'], '/tmp/scratch')

    expect(callMock).toHaveBeenLastCalledWith(
      'browser.tabCreate',
      { url: 'https://example.com', worktree: undefined },
      { timeoutMs: 60_000 }
    )
  })

  it("ignores the terminal's worktree when it was launched by another Orca profile", async () => {
    queueFixtures(
      callMock,
      worktreeListFixture([buildWorktree('/tmp/repo/other', 'other')]),
      okFixture('req_tab_create', { browserPageId: 'page-1' })
    )
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('ORCA_RUNTIME_SOURCE_ID', 'installed-source')
    vi.stubEnv('ORCA_RUNTIME_SOURCE_INCARNATION', 'installed-runtime')
    vi.stubEnv('ORCA_RUNTIME_SOURCE_PROFILE_PATH', '/tmp/orca-installed-profile')
    vi.stubEnv('ORCA_WORKTREE_ID', 'repo::/tmp/repo/installed-only')

    await main(['tab', 'create', '--url', 'https://example.com', '--json'], '/tmp/scratch')

    expect(callMock).toHaveBeenLastCalledWith(
      'browser.tabCreate',
      { url: 'https://example.com', worktree: undefined },
      { timeoutMs: 60_000 }
    )
  })

  it.each(['ORCA_WORKTREE_ID', 'ORCA_WORKSPACE_ID'])(
    'creates a tab in the folder workspace named by %s when cwd is outside it',
    async (envName) => {
      queueFixtures(
        callMock,
        worktreeListFixture([buildWorktree('/tmp/repo/other', 'other')]),
        okFixture('req_tab_create', { browserPageId: 'page-1' })
      )
      vi.spyOn(console, 'log').mockImplementation(() => {})
      vi.stubEnv(envName, 'folder:fw-1')

      await main(['tab', 'create', '--url', 'https://example.com', '--json'], '/tmp/scratch')

      expect(callMock).toHaveBeenLastCalledWith(
        'browser.tabCreate',
        { url: 'https://example.com', worktree: 'folder:fw-1' },
        { timeoutMs: 60_000 }
      )
    }
  )
})
