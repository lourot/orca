import { describe, expect, it } from 'vitest'
import {
  filterWorkspaceRows,
  type WorkspaceRowFactReader,
  type WorkspaceRowFilters
} from './workspace-row-filters'

type Row = { id: string; folder?: boolean }

const read: WorkspaceRowFactReader<Row> = {
  isArchived: () => false,
  isInHiddenProject: () => false,
  isProjectHidden: () => false,
  isFolderWorkspace: (row) => row.folder === true,
  repoId: () => 'repo',
  hostId: () => 'local',
  isOtherClient: () => false,
  isDefaultBranch: () => false,
  isAutomationCreated: () => false,
  isCliCreated: () => false,
  isDetachedHead: () => false,
  isMainWorktree: () => false,
  isSleeping: () => false
}

const noOtherFilters: WorkspaceRowFilters = {
  hideSleepingWorkspaces: false,
  alwaysShowDefaultBranchWorkspace: false,
  hideDefaultBranchWorkspace: false,
  hideAutomationGeneratedWorkspaces: false,
  hideCliCreatedWorkspaces: false,
  hideDetachedHeadWorkspaces: false,
  hideWorkspacesFromOtherDevices: false,
  filterRepoIds: [],
  visibleHostIds: ['local'],
  workspaceTagFilter: []
}

describe('filterWorkspaceRows', () => {
  it('applies the tag filter to folder workspaces, and not on a surface without tag facts', () => {
    const tagged: WorkspaceRowFactReader<Row> = {
      ...read,
      tagFacts: (row) => ({ tags: row.id === 'api' ? ['api'] : [], derivedLabels: ['acme'] })
    }
    const filters: WorkspaceRowFilters = { ...noOtherFilters, workspaceTagFilter: ['+api'] }
    const rows: Row[] = [
      { id: 'api', folder: true },
      { id: 'plain', folder: true }
    ]
    expect(filterWorkspaceRows(rows, filters, tagged).map((row) => row.id)).toEqual(['api'])
    expect(filterWorkspaceRows(rows, filters, read)).toHaveLength(2)
  })
})
