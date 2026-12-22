import { afterEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store'
import { folderWorkspaceToWorktree } from '../../../../shared/folder-workspaces/folder-workspace-worktree'
import { liftSidebarFiltersHidingWorktree } from '@/lib/workspace/activation/worktree-activation-sidebar-filters'
import {
  makeFolderWorkspace,
  makeRepo,
  makeWorktree
} from '../worktree-jump/worktree-jump-palette-test-fixtures'
import {
  filterFolderWorkspacesByColoredProject,
  revealWorktreeInColoredProjectFilter
} from './colored-project-filter'
import { computeRenderedSidebarWorktreeOrder } from './worktree-list/listing/rendered-sidebar-worktree-order'

const initialState = useAppStore.getInitialState()
afterEach(() => useAppStore.setState(initialState, true))

describe('colored project filter', () => {
  it('keeps folder siblings independently of other groups and hosts, ignoring archived colors', () => {
    const rows = [
      makeFolderWorkspace({ id: 'colored', colorTag: '#aabbcc', executionHostId: 'local' }),
      makeFolderWorkspace({ id: 'sibling', executionHostId: 'local' }),
      makeFolderWorkspace({ id: 'remote', executionHostId: 'ssh:box' }),
      makeFolderWorkspace({ id: 'other', projectGroupId: 'other' }),
      makeFolderWorkspace({
        id: 'archived',
        projectGroupId: 'other',
        colorTag: '#aabbcc',
        isArchived: true
      })
    ]
    expect(
      filterFolderWorkspacesByColoredProject(rows, [], 'local', true).map((row) => row.id)
    ).toEqual(['colored', 'sibling'])
    expect(filterFolderWorkspacesByColoredProject(rows, [], 'local', false)).toBe(rows)
  })

  it('lifts the filter for an activated excluded project but preserves it for an uncolored sibling', () => {
    const colored = makeWorktree('colored', 'Colored', { colorTag: '#aabbcc' })
    const sibling = makeWorktree('sibling', 'Sibling')
    const excluded = makeWorktree('excluded', 'Excluded', { repoId: 'other' })
    useAppStore.setState({
      repos: [makeRepo()],
      worktreesByRepo: { 'repo-1': [colored, sibling], other: [excluded] },
      workspaceColoredProjectsOnly: true,
      workspaceTagFilter: [],
      workspaceProjectQuery: '',
      sidebarBody: 'workspaces'
    })
    liftSidebarFiltersHidingWorktree(sibling)
    expect(useAppStore.getState().workspaceColoredProjectsOnly).toBe(true)
    liftSidebarFiltersHidingWorktree(excluded)
    expect(useAppStore.getState().workspaceColoredProjectsOnly).toBe(false)
  })

  it('lifts the filter for a folder in an excluded group', () => {
    const sibling = makeFolderWorkspace({ id: 'sibling' })
    const excluded = makeFolderWorkspace({ id: 'excluded', projectGroupId: 'other' })
    useAppStore.setState({
      folderWorkspaces: [makeFolderWorkspace({ colorTag: '#aabbcc' }), sibling, excluded],
      workspaceColoredProjectsOnly: true
    })
    revealWorktreeInColoredProjectFilter(useAppStore.getState(), folderWorkspaceToWorktree(sibling))
    expect(useAppStore.getState().workspaceColoredProjectsOnly).toBe(true)
    revealWorktreeInColoredProjectFilter(
      useAppStore.getState(),
      folderWorkspaceToWorktree(excluded)
    )
    expect(useAppStore.getState().workspaceColoredProjectsOnly).toBe(false)
  })

  it('omits excluded folder rows from unmounted sidebar keyboard order', () => {
    const group = {
      id: 'group-1',
      name: 'Folders',
      parentPath: null,
      parentGroupId: null,
      createdFrom: 'manual' as const,
      tabOrder: 0,
      isCollapsed: false,
      color: null,
      createdAt: 0,
      updatedAt: 0
    }
    useAppStore.setState({
      folderWorkspaces: [makeFolderWorkspace()],
      projectGroups: [group],
      workspaceColoredProjectsOnly: true,
      groupBy: 'repo',
      collapsedGroups: new Set()
    })
    expect(computeRenderedSidebarWorktreeOrder(useAppStore.getState(), new Map(), [])).toEqual([])
  })

  it('does not resurrect an excluded repository child during lineage placement', () => {
    const parent = {
      ...makeWorktree('parent', 'Parent', { colorTag: '#aabbcc' }),
      instanceId: 'parent-instance'
    }
    const child = {
      ...makeWorktree('child', 'Child', { repoId: 'other' }),
      instanceId: 'child-instance'
    }
    useAppStore.setState({
      repos: [makeRepo(), { ...makeRepo(), id: 'other', path: '/repos/other' }],
      worktreesByRepo: { 'repo-1': [parent], other: [child] },
      worktreeLineageById: {
        child: {
          worktreeId: child.id,
          worktreeInstanceId: child.instanceId,
          parentWorktreeId: parent.id,
          parentWorktreeInstanceId: parent.instanceId,
          origin: 'cli',
          capture: { source: 'terminal-context', confidence: 'inferred' },
          createdAt: 1
        }
      },
      workspaceColoredProjectsOnly: true,
      groupBy: 'repo',
      collapsedGroups: new Set()
    })
    expect(
      computeRenderedSidebarWorktreeOrder(useAppStore.getState(), new Map(), [parent])
    ).toEqual(['parent'])
  })
})
