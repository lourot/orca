// @vitest-environment happy-dom

import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { WorktreeLineage } from '../../../../../../shared/worktree/lineage-types'
import { repo, worktree } from '../grouping/worktree-list-groups-test-fixtures'
import { useWorktreeLineageDropCommit } from './use-lineage-drop-commit'

const mutations = vi.hoisted(() => ({
  assignWorktreeParent: vi.fn(),
  updateWorktreeLineage: vi.fn()
}))
vi.mock('@/store', () => ({
  useAppStore: (selector: (state: typeof mutations) => unknown) => selector(mutations)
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
        worktreeDragGroups: [{ key: 'repo:repo-1', worktreeIds: ['|parent', '|child'] }]
      })
    )
    try {
      expect(
        hook.result.current.getEligibleLineageDropTarget(
          {
            status: null,
            isPinDrop: false,
            lineageParentId: parent.id
          },
          [child.id]
        ).lineageParentId
      ).toBeNull()
      expect(hook.result.current.commitWorktreeLineageParentDrop([child.id], parent.id)).toBe(false)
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
