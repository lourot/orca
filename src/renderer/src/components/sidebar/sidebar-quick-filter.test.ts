import { describe, expect, it } from 'vitest'
import { useAppStore } from '@/store'
import {
  makeRepo,
  makeWorktree,
  makeFolderWorkspace
} from '../worktree-jump/worktree-jump-palette-test-fixtures'
import { folderWorkspaceToWorktree } from '../../../../shared/folder-workspaces/folder-workspace-worktree'
import { selectSidebarFilterState } from './worktree-list/controls/sidebar-filter-actions'
import { buildSidebarQuickFilter } from './sidebar-quick-filter'
import { sidebarActivityIdentity } from './sidebar-activity-filter'

describe('main-feed sidebar quick filters', () => {
  it('hands the quick filters a fresh filter state when only a quick filter field changes', () => {
    const base = useAppStore.getInitialState()
    const before = selectSidebarFilterState(base)
    const cases = [
      { workspaceProjectQuery: 'billing' },
      { workspaceTagFilter: ['billing'] },
      { workspaceColoredProjectsOnly: true },
      { workspaceActivityOnly: true }
    ]
    for (const change of cases) {
      selectSidebarFilterState(base)
      expect(selectSidebarFilterState({ ...base, ...change })).toMatchObject(change)
    }
    expect(selectSidebarFilterState(base)).toEqual(before)
  })

  it('combines activity, project color qualification and the project/title query', () => {
    const repo = makeRepo()
    const colored = makeWorktree('colored', 'Colored', { colorTag: '#aabbcc', hostId: 'local' })
    const active = makeWorktree('active', 'Active', { hostId: 'local' })
    const remote = { ...active, hostId: 'ssh:box' as const }
    const rows = [colored, active, remote]
    const matches = buildSidebarQuickFilter({
      filterState: {
        ...selectSidebarFilterState(useAppStore.getInitialState()),
        workspaceActivityOnly: true,
        workspaceColoredProjectsOnly: true,
        workspaceProjectQuery: 'Active'
      },
      repos: [repo],
      worktrees: rows,
      folderWorkspaces: [],
      projectGroups: [],
      defaultHostId: 'local',
      matchesActivity: (row) => row.id === active.id
    })
    expect(rows.filter((row) => matches?.(row))).toEqual([active])
  })

  it('filters folder workspaces by title, color-owning group and host-qualified activity', () => {
    const colored = makeFolderWorkspace({
      id: 'colored',
      colorTag: '#aabbcc',
      executionHostId: 'local'
    })
    const active = makeFolderWorkspace({ id: 'active', name: 'Active', executionHostId: 'local' })
    const remote = { ...active, executionHostId: 'ssh:box' as const }
    const folders = [colored, active, remote]
    const matches = buildSidebarQuickFilter({
      filterState: {
        ...selectSidebarFilterState(useAppStore.getInitialState()),
        workspaceActivityOnly: true,
        workspaceColoredProjectsOnly: true,
        workspaceProjectQuery: 'Active'
      },
      repos: [],
      worktrees: [],
      folderWorkspaces: folders,
      projectGroups: [],
      defaultHostId: 'local',
      matchesActivity: (row) =>
        sidebarActivityIdentity(row, undefined, 'local') === 'local|folder:active'
    })
    expect(folders.filter((folder) => matches?.(folderWorkspaceToWorktree(folder)))).toEqual([
      active
    ])
  })
})
