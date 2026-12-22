import { describe, expect, it } from 'vitest'
import type { ExecutionHostId } from '../../shared/execution-host/execution-host'
import { emitLocalBranchDeleted } from '../git/local-branch-deletion-events'
import { OrcaRuntimeService } from './orca-runtime'
import { withDurableRuntimeStore } from './construction/test-context/runtime-durable-store-fixture'

function storeWithChildOn(branch: string) {
  const metas: Partial<Record<ExecutionHostId, Record<string, { baseRef?: string }>>> = {
    local: { 'repo-1::/child': { baseRef: branch } }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: fixture supplies only the store reads construction and retargeting make.
  const store = withDurableRuntimeStore({
    getRepos: () => [
      { id: 'repo-1', path: '/repo', displayName: 'repo', badgeColor: '', addedAt: 1 }
    ],
    getRepo: () => undefined,
    getAllWorktreeMeta: () => ({}),
    getAllWorktreeMetaForHost: (hostId: ExecutionHostId) => metas[hostId] ?? {},
    getWorktreeMeta: () => undefined,
    setWorktreeMeta: (
      target: { id: string; hostId: ExecutionHostId },
      meta: { baseRef?: string }
    ) => Object.assign(metas[target.hostId]?.[target.id] ?? {}, meta),
    flushOrThrow: () => {}
  }) as never
  return { store, metas }
}

describe('runtime base ref retargeting', () => {
  it('retargets through the newest runtime with a store only', () => {
    const first = storeWithChildOn('feature-a')
    const second = storeWithChildOn('feature-a')
    new OrcaRuntimeService(first.store)
    new OrcaRuntimeService(second.store)
    new OrcaRuntimeService()

    emitLocalBranchDeleted({ repoPath: '/repo', branchName: 'feature-a' })

    expect(first.metas.local?.['repo-1::/child']).toEqual({ baseRef: 'feature-a' })
    expect(second.metas.local?.['repo-1::/child']).toEqual({ baseRef: undefined })
  })
})
