import { useCallback, useMemo } from 'react'
import { useAppStore } from '@/store'
import { useAllWorktrees } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { folderWorkspaceToWorktree } from '../../../../shared/folder-workspaces/folder-workspace-worktree'
import type { Worktree } from '../../../../shared/worktree/types'
import { getWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import {
  collectWorkspaceTags,
  countAtTagLimit,
  planTagToggle,
  type WorkspaceTagSummary
} from './workspace-tag-actions'
import { enqueueTagWrite } from './workspace-tag-writes'

export type WorkspaceTagCommands = {
  allTags: WorkspaceTagSummary[]
  /** Current store rows for a captured selection; menus snapshot rows when they open. */
  resolveLive: (workspaces: readonly Worktree[]) => Worktree[]
  toggleTag: (workspaces: readonly Worktree[], tag: string) => Promise<void>
}

/** Tag reads for an open menu, and queued tag writes over git worktrees and folder workspaces alike. */
export function useWorkspaceTagCommands(): WorkspaceTagCommands {
  const worktrees = useAllWorktrees()
  const folderWorkspaces = useAppStore((s) => selectFolderWorkspaces(s))

  const allWorkspaces = useMemo(
    () => [
      ...worktrees,
      ...folderWorkspaces.map((workspace) => folderWorkspaceToWorktree(workspace))
    ],
    [worktrees, folderWorkspaces]
  )
  const allTags = useMemo(() => collectWorkspaceTags(allWorkspaces), [allWorkspaces])
  const resolveLive = useCallback(
    (workspaces: readonly Worktree[]) => {
      const live = new Map(allWorkspaces.map((entry) => [getWorktreeHostIdentity(entry), entry]))
      return workspaces.map((entry) => live.get(getWorktreeHostIdentity(entry)) ?? entry)
    },
    [allWorkspaces]
  )
  const toggleTag = useCallback((workspaces: readonly Worktree[], tag: string) => {
    const identities = new Set(workspaces.map(getWorktreeHostIdentity))
    return enqueueTagWrite((all) => {
      const targets = all.filter((entry) => identities.has(getWorktreeHostIdentity(entry)))
      return { updates: planTagToggle(targets, tag), atLimitCount: countAtTagLimit(targets, tag) }
    })
  }, [])

  return { allTags, resolveLive, toggleTag }
}
