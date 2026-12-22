import { folderIdOfSelector } from '../../../../src/shared/workspace/identity/workspace-scope'
import { normalizeHexColor } from '../../../../src/shared/hex-color'
import { ServerRowSnapshots } from '../../worktree/execution-hosts/server-workspaces'
import { readWorktreeCatalogSnapshot } from '../../worktree/catalog/worktree-catalog-snapshot-client'
import { isSameWorktreeRow } from '../../worktree/row-presentation/worktree-host-row-identity'
import type { MobileRelayHost } from '../../../../src/shared/remote-runtime/relay/mobile-relay-hosts-contract'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import { gitColorWrite, folderColorWrite } from '../host-screen-operations'

export async function readColorOwner(
  client: RpcClient,
  row: Worktree,
  hosts: readonly MobileRelayHost[]
) {
  // The normal relay query retains old rows on failure, so it cannot confirm a write.
  const remote = row.hostId?.startsWith('runtime:')
  let rows: readonly Worktree[] | null | undefined
  if (remote) {
    const host = hosts.find(
      (candidate) => candidate.hostId === row.hostId && candidate.relay === 'ready'
    )
    if (!host) {
      return undefined
    }
    rows = (await new ServerRowSnapshots(false).read(client, [host]))[0]
  } else {
    rows = (await readWorktreeCatalogSnapshot(client, undefined)).worktrees
  }

  if (!rows) {
    return undefined
  }
  const matches = rows.filter((other) => other.worktreeId === row.worktreeId)
  return matches.length === 1 && matches[0] && isSameWorktreeRow(matches[0], row)
    ? matches[0]
    : undefined
}

export async function writeWorkspaceColor(
  owner: RpcClient | null,
  item: Worktree,
  colorTag: string | null
) {
  if (!owner || (colorTag !== null && normalizeHexColor(colorTag) !== colorTag)) {
    throw new Error('Invalid workspace color target')
  }
  if (item.workspaceKind === 'folder-workspace') {
    const folderWorkspaceId = folderIdOfSelector(item.worktreeId)
    if (!folderWorkspaceId) {
      throw new Error('Invalid folder workspace')
    }
    const result = folderColorWrite.interpret(
      await folderColorWrite.request(owner, { folderWorkspaceId, colorTag })
    )
    if (result.id !== folderWorkspaceId || result.colorTag !== colorTag) {
      throw new Error('Unconfirmed folder color')
    }
  } else {
    const result = gitColorWrite.interpret(
      await gitColorWrite.request(owner, { worktree: 'id:' + item.worktreeId, colorTag })
    )
    if (result.worktree.id !== item.worktreeId) {
      throw new Error('Unconfirmed workspace color')
    }
  }
}
