// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from 'vitest'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'
import { renderHook } from '@testing-library/react'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import type { WorktreeLineage } from '../../../../../../shared/worktree/lineage-types'
import type { Worktree } from '../../../../../../shared/worktree/types'

import {
  getRenderedLineageChipKeys,
  resolveChildWorkspacesToggleGroupKey
} from './child-workspaces-toggle-target'
import { computeRenderedSidebarRows } from '../../worktree-list/listing/rendered-sidebar-worktree-order'
import { useSidebarWorktreeSelection } from '../../worktree-list/navigation/use-selection'
import { getPinnedWorktreeDisplayPolicy } from '../../../../../../shared/sidebar-list/row-types'
import {
  setVisibleWorktreeIds,
  setVisibleWorktreeShortcutTargets
} from '../../worktree-list/listing/visible-worktrees'
import { computeVisibleWorktrees } from '../../worktree-list/listing/compute-visible-worktrees'
import { buildVisibleWorktreeOptionsFromState } from '../../worktree-list/listing/visible-worktree-options-from-state'
import { repo, worktree } from '../../worktree-list/grouping/worktree-list-groups-test-fixtures'
import { projectWorktreeParentsFromState } from '../../project-worktree-parents-from-state'

const initialState = useAppStore.getInitialState()
const parent: Worktree = { ...worktree, id: 'parent', instanceId: 'parent-instance' }
const child: Worktree = { ...worktree, id: 'child', instanceId: 'child-instance' }
const edge: WorktreeLineage = {
  worktreeId: child.id,
  worktreeInstanceId: 'child-instance',
  parentWorktreeId: parent.id,
  parentWorktreeInstanceId: 'parent-instance',
  origin: 'manual',
  capture: { source: 'manual-action', confidence: 'explicit' },
  createdAt: 1
}
type HoverDocument = NonNullable<Parameters<typeof resolveChildWorkspacesToggleGroupKey>[2]>
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the no-hover fixture supplies only the empty NodeList methods the identity reader uses.
const noHover = {
  querySelectorAll: () => ({ length: 0, item: () => null })
} as unknown as HoverDocument

function seed(overrides: Partial<AppState> = {}): AppState {
  useAppStore.setState(
    {
      ...initialState,
      repos: [repo],
      worktreesByRepo: { [repo.id]: [parent, child] },
      worktreeLineageById: { [child.id]: edge },
      activeWorktreeId: parent.id,
      showSleepingWorkspaces: true,
      filterRepoIds: [],
      groupBy: 'none',
      ...overrides
    },
    true
  )
  return useAppStore.getState()
}

function target(state: AppState): string | null {
  return resolveChildWorkspacesToggleGroupKey(
    state,
    getRenderedLineageChipKeys(state, new Map()),
    noHover,
    projectWorktreeParentsFromState(state)
  )
}

describe('child workspace shortcut follows canonical rendered chips', () => {
  it.each([false, true])(
    'toggles Git children from the parent and leaf with mounted=%s',
    (mounted) => {
      const state = seed({
        groupBy: 'repo',
        worktreeLineageById: {},
        worktreesByRepo: {
          [repo.id]: [
            { ...parent, branch: 'refs/heads/base' },
            { ...child, branch: 'refs/heads/feature', baseRef: 'base' }
          ]
        }
      })
      const hook = mounted
        ? renderHook(() =>
            useSidebarWorktreeSelection({
              sectionRows: computeRenderedSidebarRows(
                state,
                new Map(),
                state.worktreesByRepo[repo.id] ?? []
              ),
              pinnedDisplayPolicy: 'single-location',
              active: { worktreeId: state.activeWorktreeId, hostId: LOCAL_EXECUTION_HOST_ID }
            })
          )
        : null
      try {
        expect(target(state)).toBe('project-tree:|parent')
        expect(target({ ...state, activeWorktreeId: child.id })).toBe('project-tree:|parent')
      } finally {
        hook?.unmount()
      }
    }
  )

  afterEach(() => {
    useAppStore.setState(initialState, true)
    setVisibleWorktreeIds(null)
    setVisibleWorktreeShortcutTargets(null)
  })

  it('uses the mounted rows when a temporary reveal overrides the sleeping filter', () => {
    const state = seed({ showSleepingWorkspaces: false })
    expect(target(state)).toBeNull()
    const visibleWorktrees = computeVisibleWorktrees(state.worktreesByRepo, [], {
      ...buildVisibleWorktreeOptionsFromState(state, new Map(), new Map([[repo.id, repo]])),
      forcedVisibleWorktreeIds: [child.id]
    })
    const sectionRows = computeRenderedSidebarRows(state, new Map(), visibleWorktrees)
    const hook = renderHook(() =>
      useSidebarWorktreeSelection({
        sectionRows,
        pinnedDisplayPolicy: getPinnedWorktreeDisplayPolicy(state.settings),
        active: { worktreeId: state.activeWorktreeId, hostId: LOCAL_EXECUTION_HOST_ID }
      })
    )
    try {
      expect(target(state)).toBe('lineage:parent')
    } finally {
      hook.unmount()
    }
  })

  it('does not flip hidden state while a mounted host drag removes the cards', () => {
    const state = seed()
    const hook = renderHook(() =>
      useSidebarWorktreeSelection({
        sectionRows: [],
        pinnedDisplayPolicy: getPinnedWorktreeDisplayPolicy(state.settings),
        active: { worktreeId: state.activeWorktreeId, hostId: LOCAL_EXECUTION_HOST_ID }
      })
    )
    try {
      expect(target(state)).toBeNull()
    } finally {
      hook.unmount()
    }
  })
})
