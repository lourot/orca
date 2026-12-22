import { describe, expect, it, vi } from 'vitest'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { liveRow } from '../../worktree/workspace-list/live-worktree-row.test-fixture'
import { readColorOwner, writeWorkspaceColor } from './workspace-color-mutation'

vi.mock('../../worktree/execution-hosts/relay-hosts-feed', () => ({ relayHostsFeed: vi.fn() }))

function clientFor(result: unknown) {
  const sendRequest = vi.fn(async (_method: string, _params: unknown) => ({
    id: 'c',
    ok: true,
    result,
    _meta: { runtimeId: 'r' }
  }))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the operations use only the request port.
  return { client: { sendRequest } as unknown as RpcClient, sendRequest }
}

describe('workspace color writes', () => {
  it('sends only an absolute color and the appropriate owner selector', async () => {
    const git = clientFor({ worktree: { id: 'r::/w' } })
    await writeWorkspaceColor(git.client, liveRow({ worktreeId: 'r::/w' }), '#aabbcc')
    expect(git.sendRequest.mock.calls[0]?.slice(0, 2)).toEqual([
      'worktree.set',
      { worktree: 'id:r::/w', colorTag: '#aabbcc' }
    ])
    const folder = clientFor({ id: 'a', colorTag: null })
    await writeWorkspaceColor(
      folder.client,
      liveRow({ worktreeId: 'folder:a', workspaceKind: 'folder-workspace' }),
      null
    )
    expect(folder.sendRequest.mock.calls[0]?.slice(0, 2)).toEqual([
      'folderWorkspace.setColorTag',
      { folderWorkspaceId: 'a', colorTag: null }
    ])
  })
  it('refuses ambiguous selectors and never reads a disconnected server through the desktop', async () => {
    const row = liveRow({ worktreeId: 'r::/w', hostId: 'local' })
    const { client, sendRequest } = clientFor({ worktrees: [row, { ...row, hostId: 'ssh:other' }] })
    expect(await readColorOwner(client, row, [])).toBeUndefined()
    sendRequest.mockClear()
    expect(await readColorOwner(client, { ...row, hostId: 'runtime:missing' }, [])).toBeUndefined()
    expect(sendRequest).not.toHaveBeenCalled()
  })
})
