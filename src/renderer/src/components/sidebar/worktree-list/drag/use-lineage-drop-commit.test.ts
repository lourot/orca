// @vitest-environment happy-dom

import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { WorktreeLineage } from '../../../../../../shared/worktree/lineage-types'
import { getWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'
import { repo, worktree } from '../grouping/worktree-list-groups-test-fixtures'
import { useWorktreeLineageDropCommit } from './use-lineage-drop-commit'

const mutations = vi.hoisted(() => ({
  assignWorktreeParent: vi.fn(),
  updateWorktreeLineage: vi.fn()
}))
vi.mock('@/store', () => ({
  useAppStore: Object.assign(
    (selector: (state: typeof mutations) => unknown) => selector(mutations),
    {
      getState: () => mutations
    }
  )
}))
vi.mock('@/store/slices/runtime-status/views/use-runtime-status-view', () => ({
  useAppStoreWithHostStatuses: () => undefined
}))
vi.mock('@/store/slices/worktrees/listing/use-worktree-catalog', () => ({
  useAllWorktrees: () => []
}))
vi.mock('@/store/slices/worktrees/metadata/cross-store-lineage-parents', () => ({
  selectSidebarLineageParentIdentities: () => undefined
}))

describe('project tree drag boundaries', () => {
  it('rejects nesting and unnesting without mutating stored Orca relationships', () => {
    const parent = { ...worktree, id: 'parent', instanceId: 'parent-instance' }
    const child = { ...worktree, id: 'child', instanceId: 'child-instance' }
    const lineage: WorktreeLineage = {
      worktreeId: child.id,
      worktreeInstanceId: 'child-instance',
      parentWorktreeId: parent.id,
      parentWorktreeInstanceId: 'parent-instance',
      origin: 'manual',
      capture: { source: 'manual-action', confidence: 'explicit' },
      createdAt: 1
    }
    const hook = renderHook(() =>
      useWorktreeLineageDropCommit({
        disabled: true,
        repoMap: new Map([[repo.id, repo]]),
        worktreeMap: new Map([
          [parent.id, parent],
          [child.id, child]
        ]),
        worktreeLineageById: { child: lineage },
        getWorktreeDragGroups: () => [{ key: 'repo:repo-1', worktreeIds: ['|parent', '|child'] }],
        keepsFolderParent: () => false,
        captureFolderRetention: (point) => point
      })
    )
    try {
      expect(
        hook.result.current.getEligibleLineageDropTarget(
          {
            status: null,
            isPinDrop: false,
            lineageParentIdentity: getWorktreeHostIdentity(parent)
          },
          [child]
        ).lineageParentIdentity
      ).toBeNull()
      expect(
        hook.result.current.commitWorktreeLineageParentDrop(
          [child],
          getWorktreeHostIdentity(parent)
        )
      ).toBe(false)
      hook.result.current.clearReorderedWorktreeParents({
        draggedIds: [child.id],
        sourceGroupKey: 'repo:repo-1'
      })
      expect(mutations.assignWorktreeParent).not.toHaveBeenCalled()
      expect(mutations.updateWorktreeLineage).not.toHaveBeenCalled()
    } finally {
      hook.unmount()
    }
  })
})
