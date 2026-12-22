import { getFolderWorkspaceWorktree } from '../../../shared/folder-workspaces/folder-workspace-worktree'
import type { AppState } from '@/store/types'
import { resolveQualifiedIndexedFolderWorkspace } from '@/store/folder-workspaces/folder-workspace-record-index'
import type { Worktree } from '../../../shared/worktree/types'
import { dedupePaletteWorktrees } from './workspace/search/palette-repo-resolution'

/** Every known workspace, git worktrees and folder workspaces alike, deduplicated across hosts. */
export function buildPaletteWorkspaces({
  worktreesByRepo,
  folderWorkspaces,
  repos,
  projectGroups
}: Pick<AppState, 'repos' | 'projectGroups' | 'worktreesByRepo' | 'folderWorkspaces'>): Worktree[] {
  return dedupePaletteWorktrees([
    ...Object.values(worktreesByRepo).flat(),
    ...folderWorkspaces.map((folder) => {
      const result = resolveQualifiedIndexedFolderWorkspace(
        { folderWorkspaces, repos, projectGroups },
        folder.id
      )
      return getFolderWorkspaceWorktree(
        folder,
        result.kind === 'selected' && result.value.workspace === folder ? result.value : undefined
      )
    })
  ])
}
