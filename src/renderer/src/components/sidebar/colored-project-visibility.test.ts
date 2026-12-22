import { describe, expect, it } from 'vitest'
import { useAppStore } from '@/store'
import type { WorktreeLineage } from '../../../../shared/worktree/lineage-types'
import {
  makeWorktree as workspace,
  makeRepo
} from '../worktree-jump/worktree-jump-palette-test-fixtures'
import {
  computeVisibleWorktreeIds,
  type VisibleWorktreeOptions
} from './worktree-list/listing/compute-visible-worktrees'
import { buildVisibleWorktreeOptionsFromState } from './worktree-list/listing/visible-worktree-options-from-state'

function makeWorktree(id: string, repoId = 'repo1') {
  return { ...workspace(id, id, { repoId }), instanceId: `${id}-instance` }
}

function makeWorktreeLineage(
  child: ReturnType<typeof makeWorktree>,
  parent: ReturnType<typeof makeWorktree>
): WorktreeLineage {
  return {
    worktreeId: child.id,
    worktreeInstanceId: child.instanceId,
    parentWorktreeId: parent.id,
    parentWorktreeInstanceId: parent.instanceId,
    origin: 'cli',
    capture: { source: 'terminal-context', confidence: 'inferred' },
    createdAt: 1
  }
}

function visibleOptions(overrides: Partial<VisibleWorktreeOptions> = {}): VisibleWorktreeOptions {
  const repoMap = new Map(['repo1', 'repo2'].map((id) => [id, { ...makeRepo(), id }]))
  return {
    ...buildVisibleWorktreeOptionsFromState(useAppStore.getInitialState(), new Map(), repoMap),
    showSleepingWorkspaces: true,
    filterRepoIds: [],
    workspaceTagFilter: [],
    hideDefaultBranchWorkspace: false,
    hideAutomationGeneratedWorkspaces: false,
    hideCliCreatedWorkspaces: false,
    hideDetachedHeadWorkspaces: false,
    hideWorkspacesFromOtherDevices: false,
    ...overrides
  }
}

describe('computeVisibleWorktreeIds with colored projects', () => {
  it('keeps uncolored siblings and descendants, but not other repositories or cross-project ancestors', () => {
    const parent = makeWorktree('parent', 'repo2')
    const colored = { ...makeWorktree('colored'), colorTag: '#AABBCC' }
    const sibling = makeWorktree('sibling')
    const child = makeWorktree('child')
    const rows = { repo1: [colored, sibling, child], repo2: [parent] }
    expect(
      computeVisibleWorktreeIds(
        rows,
        ['colored', 'sibling', 'child', 'parent'],
        visibleOptions({
          workspaceColoredProjectsOnly: true,
          worktreeLineageById: {
            [colored.id]: makeWorktreeLineage(colored, parent),
            [child.id]: makeWorktreeLineage(child, sibling)
          }
        })
      )
    ).toEqual(['colored', 'sibling', 'child'])
  })

  it('qualifies before sleeping and text filters, and updates when the last color is removed', () => {
    const colored = { ...makeWorktree('colored'), colorTag: '#aabbcc' }
    const sibling = makeWorktree('sibling')
    const opts = visibleOptions({
      workspaceColoredProjectsOnly: true,
      showSleepingWorkspaces: false,
      tabsByWorktree: { sibling: [{ id: 'tab' }] },
      ptyIdsByTabId: { tab: ['pty'] },
      projectQuery: 'sibling'
    })
    expect(
      computeVisibleWorktreeIds({ repo1: [colored, sibling] }, ['colored', 'sibling'], opts)
    ).toEqual(['sibling'])
    expect(
      computeVisibleWorktreeIds(
        { repo1: [{ ...colored, colorTag: null }, sibling] },
        ['colored', 'sibling'],
        opts
      )
    ).toEqual([])
  })

  it.each([
    { colorTag: undefined, isArchived: false },
    { colorTag: null, isArchived: false },
    { colorTag: 'invalid', isArchived: false },
    { colorTag: '#aabbcc', isArchived: true }
  ])('does not qualify from $colorTag with archived=$isArchived', (color) => {
    const rows = { repo1: [{ ...makeWorktree('colored'), ...color }, makeWorktree('sibling')] }
    expect(
      computeVisibleWorktreeIds(rows, [], visibleOptions({ workspaceColoredProjectsOnly: true }))
    ).toEqual([])
    expect(computeVisibleWorktreeIds(rows, [], visibleOptions())).toContain('sibling')
  })

  it('does not let another execution host qualify a local copy of a repository', () => {
    const local = { ...makeWorktree('local'), hostId: 'local' as const }
    const remote = { ...makeWorktree('remote'), hostId: 'ssh:box' as const, colorTag: '#aabbcc' }
    expect(
      computeVisibleWorktreeIds(
        { repo1: [local, remote] },
        [],
        visibleOptions({
          workspaceColoredProjectsOnly: true
        })
      )
    ).toEqual(['remote'])
  })
})
