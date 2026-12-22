import { useMemo } from 'react'
import { useAppStore } from '@/store'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { buildPaletteWorkspaces } from '@/lib/palette-workspaces'
import { buildSearchableBrowserPages } from '@/lib/browser/palette/browser-palette-page-entries'
import {
  searchBrowserPages,
  type BrowserPaletteSearchResult
} from '@/lib/browser/palette/browser-palette-search'
import type { Worktree } from '../../../../shared/worktree/types'
import { getRepoHostIdentity } from '../../../../shared/repository/repo-host-identity'
import { buildWorktreeJumpPaletteWorktreeMaps } from '../worktree-jump/workspaces/worktree-jump-palette-worktree-maps'

/** Every open browser page in every workspace matching the query, built like Cmd+J's list. */
export function useBrowserTabsPageOpenTabs(query: string): {
  results: BrowserPaletteSearchResult[]
  workspaces: Worktree[]
} {
  const worktreesByRepo = useAppStore((s) => selectWorktreesByRepo(s))
  const folderWorkspaces = useAppStore((s) => selectFolderWorkspaces(s))
  const repos = useAppStore((s) => s.repos)
  const projectGroups = useAppStore((s) => s.projectGroups)
  const browserTabsByWorktree = useAppStore((s) => s.browserTabsByWorktree)
  const browserPagesByWorkspace = useAppStore((s) => s.browserPagesByWorkspace)
  const unifiedTabsByWorktree = useAppStore((s) => s.unifiedTabsByWorktree)
  const activeBrowserTabId = useAppStore((s) => s.activeBrowserTabId)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const activeWorkspaceExecutionHostId = useAppStore((s) => s.activeWorkspaceExecutionHostId)
  const activeTabType = useAppStore((s) => s.activeTabType)

  const workspaces = useMemo(
    () => buildPaletteWorkspaces({ worktreesByRepo, folderWorkspaces, repos, projectGroups }),
    [folderWorkspaces, projectGroups, repos, worktreesByRepo]
  )
  const entries = useMemo(
    () =>
      buildSearchableBrowserPages({
        worktrees: workspaces,
        ownershipWorktrees: workspaces,
        repoMap: new Map(repos.map((repo) => [repo.id, repo])),
        repoMapByHostIdentity: new Map(repos.map((repo) => [getRepoHostIdentity(repo), repo])),
        worktreeOrder: buildWorktreeJumpPaletteWorktreeMaps(workspaces).worktreeOrder,
        browserTabsByWorktree,
        browserPagesByWorkspace,
        unifiedTabsByWorktree,
        activeBrowserTabId,
        activeWorktreeId,
        activeWorkspaceExecutionHostId,
        activeTabType
      }),
    [
      workspaces,
      repos,
      browserTabsByWorktree,
      browserPagesByWorkspace,
      unifiedTabsByWorktree,
      activeBrowserTabId,
      activeWorktreeId,
      activeWorkspaceExecutionHostId,
      activeTabType
    ]
  )
  const results = useMemo(() => searchBrowserPages(entries, query.trim()), [entries, query])
  return { results, workspaces }
}
