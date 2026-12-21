import '../../../../../shared/native-chat/every-agent-chat.test-fixture'
import { describe, expect, it, vi } from 'vitest'
import { RpcDispatcher } from '../../dispatcher'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import { MOBILE_RPC_METHOD_ROUTES } from '../../server/runtime-rpc-mobile-method-routing'
import { FOLDER_WORKSPACE_METHODS } from './folder-workspace'

describe('mobile folder color', () => {
  it('permits only a color and delegates to a unique folder, including clear', async () => {
    const updateFolderWorkspace = vi.fn(
      async (id: string, updates: { colorTag: string | null }) => ({ id, ...updates })
    )
    const runtime = { getRuntimeId: () => 'test', updateFolderWorkspace }
    const dispatcher = new RpcDispatcher({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: dispatch uses only this runtime slice.
      runtime: runtime as unknown as OrcaRuntimeService,
      methods: FOLDER_WORKSPACE_METHODS
    })
    const method = 'folderWorkspace.setColorTag'
    expect(MOBILE_RPC_METHOD_ROUTES.get(method)).toBe('execution-host')
    expect(MOBILE_RPC_METHOD_ROUTES.has('folderWorkspace.update')).toBe(false)
    for (const [params, ok] of [
      [{ colorTag: '#ABC' }, true],
      [{ colorTag: null }, true],
      [{ colorTag: 'red' }, false],
      [{ colorTag: null, name: 'x' }, false]
    ] as const) {
      expect(
        await dispatcher.dispatch({
          id: 'c',
          authToken: 'tok',
          method,
          params: { folderWorkspaceId: 'f', ...params }
        })
      ).toMatchObject({ ok })
    }
    expect(updateFolderWorkspace.mock.calls).toEqual([
      ['f', { colorTag: '#aabbcc' }, { requireUniqueId: true }],
      ['f', { colorTag: null }, { requireUniqueId: true }]
    ])
  })
})
