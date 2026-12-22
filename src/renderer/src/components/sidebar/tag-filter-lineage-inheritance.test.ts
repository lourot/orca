import { describe, expect, it, vi } from 'vitest'
import { NO_HIDDEN_PROJECTS } from '../../../../shared/project/catalog/hidden-projects'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { WorktreeLineage } from '../../../../shared/worktree/lineage-types'
import type { Worktree } from '../../../../shared/worktree/types'
import {
  computeVisibleWorktreeIds,
  type VisibleWorktreeOptions
} from './worktree-list/listing/compute-visible-worktrees'
import { revealWorktreeInTagFilter } from './tag-filter-reveal'
import { repo, worktree } from './worktree-list/grouping/worktree-list-groups-test-fixtures'

const parentRepo: Repo = { ...repo, id: 'backbone', path: '/home/alice/acme/backbone' }
const childRepo: Repo = { ...repo, id: 'apis', path: '/home/alice/zeta/apis' }
const parent: Worktree = {
  ...worktree,
  id: 'parent',
  instanceId: 'parent-instance',
  repoId: parentRepo.id,
  tags: ['lifecycle']
}
const child: Worktree = {
  ...worktree,
  id: 'child',
  instanceId: 'child-instance',
  repoId: childRepo.id
}
const grandchild: Worktree = {
  ...worktree,
  id: 'grandchild',
  instanceId: 'grandchild-instance',
  repoId: childRepo.id
}
const other: Worktree = {
  ...worktree,
  id: 'other',
  instanceId: 'other-instance',
  repoId: childRepo.id
}

function lineage(row: Worktree, of: Worktree): WorktreeLineage {
  return {
    worktreeId: row.id,
    worktreeInstanceId: row.instanceId!,
    parentWorktreeId: of.id,
    parentWorktreeInstanceId: of.instanceId!,
    origin: 'cli',
    capture: { source: 'explicit-cli-flag', confidence: 'explicit' },
    createdAt: 1
  }
}

const worktreesByRepo = { [parentRepo.id]: [parent], [childRepo.id]: [child, grandchild, other] }
const worktreeLineageById = {
  [child.id]: lineage(child, parent),
  [grandchild.id]: lineage(grandchild, child)
}
const repos = [parentRepo, childRepo]

const options: VisibleWorktreeOptions = {
  hiddenProjects: NO_HIDDEN_PROJECTS,
  filterRepoIds: [],
  workspaceTagFilter: [],
  showSleepingWorkspaces: true,
  tabsByWorktree: {},
  ptyIdsByTabId: {},
  worktreeIdsWithLiveAgent: new Set(),
  hideDefaultBranchWorkspace: false,
  hideAutomationGeneratedWorkspaces: false,
  hideCliCreatedWorkspaces: false,
  hideDetachedHeadWorkspaces: false,
  hideWorkspacesFromOtherDevices: false,
  pairedDeviceIdsByEnvironment: new Map(),
  repoMap: new Map(repos.map((entry) => [entry.id, entry])),
  workspaceHostScope: 'all',
  defaultHostId: 'local',
  worktreeLineageById
}

function visibleIds(workspaceTagFilter: string[]): string[] {
  return computeVisibleWorktreeIds(worktreesByRepo, [], { ...options, workspaceTagFilter }).sort()
}

describe('tag filter lineage inheritance', () => {
  it('hides a whole subtree with its root label, though children carry no tag', () => {
    expect(visibleIds(['-lifecycle'])).toEqual(['other'])
  })

  it('shows a whole subtree with its root label', () => {
    expect(visibleIds(['+lifecycle'])).toEqual(['child', 'grandchild', 'parent'])
  })

  it('hides a cross-folder subtree with the root folder label', () => {
    expect(visibleIds(['-acme'])).toEqual(['other'])
  })

  it('does not count children of a tagged parent as No tag', () => {
    expect(visibleIds(['-'])).toEqual(['child', 'grandchild', 'parent'])
  })

  it('reveals a child hidden only by its parent label', () => {
    const setWorkspaceTagFilter = vi.fn()
    revealWorktreeInTagFilter(
      {
        workspaceTagFilter: ['-lifecycle'],
        setWorkspaceTagFilter,
        repos,
        worktreesByRepo,
        worktreeLineageById
      },
      grandchild
    )
    expect(setWorkspaceTagFilter).toHaveBeenCalledWith([])
  })
})
