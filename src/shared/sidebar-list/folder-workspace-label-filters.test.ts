import { describe, expect, it } from 'vitest'
import type { FolderWorkspace } from '../folder-workspaces/folder-workspace-types'
import { filterFolderWorkspacesByLabels } from './folder-workspace-label-filters'

function folder(id: string, folderPath: string, tags?: string[]): FolderWorkspace {
  return {
    id,
    projectGroupId: 'group',
    name: id,
    folderPath,
    tags,
    linkedTask: null,
    comment: '',
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 0,
    createdAt: 0,
    updatedAt: 0
  }
}

const tagged = folder('tagged', '/home/alice/acme/notes', ['billing'])
const untagged = folder('untagged', '/home/alice/zeta/docs')

function keptIds(workspaceTagFilter: string[]): string[] {
  return filterFolderWorkspacesByLabels({
    folderWorkspaces: [tagged, untagged],
    workspaceTagFilter
  }).map((workspace) => workspace.id)
}

describe('filterFolderWorkspacesByLabels', () => {
  it('applies the tag filter to folder workspaces by manual tag, folder label and No tag', () => {
    expect(keptIds(['+billing'])).toEqual(['tagged'])
    expect(keptIds(['-zeta'])).toEqual(['tagged'])
    expect(keptIds(['+'])).toEqual(['untagged'])
  })

  it('matches the typed query against the project group name, a tag or the workspace name', () => {
    const filter = (projectQuery: string): string[] =>
      filterFolderWorkspacesByLabels({
        folderWorkspaces: [tagged, untagged],
        workspaceTagFilter: [],
        projectQuery,
        projectGroups: [{ id: 'group', name: 'Research notes' }]
      }).map((workspace) => workspace.id)
    expect(filter('search no')).toEqual(['tagged', 'untagged'])
    expect(filter('bill')).toEqual(['tagged'])
    expect(filter('zeta')).toEqual([])
    expect(filter('untag')).toEqual(['untagged'])
  })

  it('returns the same array when the tag filter is empty', () => {
    const folderWorkspaces = [tagged, untagged]
    expect(filterFolderWorkspacesByLabels({ folderWorkspaces, workspaceTagFilter: [] })).toBe(
      folderWorkspaces
    )
  })
})
