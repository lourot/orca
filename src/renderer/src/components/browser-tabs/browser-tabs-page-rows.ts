import type { BrowserPage } from '../../../../shared/browser/workspaces/browser-workspace-types'
import { browserPageDocLocationsEqual } from '../../../../shared/browser/workspaces/browser-page-doc-location'
import { fileUriToFilesystemPath } from '../../../../shared/file-links/file-uri-path'
import {
  isPathInsideOrEqual,
  normalizeRuntimePathForComparison,
  relativePathInsideRoot
} from '../../../../shared/file-access/cross-platform-path'
import {
  getWorktreeExecutionHostId,
  isLocalExecutionHost,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'
import {
  isLocalFileHistoryUrl,
  normalizeBrowserHistoryUrl
} from '../../../../shared/workspace-session/workspace-session-browser-history'
import type { BrowserPaletteSearchResult } from '@/lib/browser/palette/browser-palette-search'
import { resolvePaletteRepoForWorktree } from '@/lib/workspace/search/palette-repo-resolution'
import { getRepoHostIdentity } from '../../../../shared/repository/repo-host-identity'
import type { BrowserAddressBarSuggestion } from '../browser-pane/assemble-chrome/address-bar/browser-address-bar-suggestions'

export type OpenBrowserPageTarget = { worktreeId: string; workspaceId: string; pageId: string }

/** Rows sharing a title, folded into one expandable row when there are several. */
export type TitleFold<T> = {
  key: string
  title: string
  items: T[]
}

/** A history row for a local file: a `file:` page or a previewed workspace document. */
export function isLocalFileHistoryRow(row: BrowserAddressBarSuggestion): boolean {
  return Boolean(row.docLocation) || isLocalFileHistoryUrl(row.normalizedUrl ?? '')
}

/** The filesystem path of a `file:` URL; null for any other URL or one that does not parse. */
export function fileUrlPath(url: string): string | null {
  if (!isLocalFileHistoryUrl(url)) {
    return null
  }
  try {
    return fileUriToFilesystemPath(new URL(url))
  } catch {
    return null
  }
}

/** The filesystem path shown for a local-file row; the raw URL when it does not parse. */
export function localFileRowPath(row: BrowserAddressBarSuggestion): string {
  return row.docLocation ? row.docLocation.filePath : (fileUrlPath(row.url) ?? row.url)
}

/** The open page already showing a local-file row, so a click jumps instead of duplicating it. */
export function findOpenPageForLocalFileRow(
  row: BrowserAddressBarSuggestion,
  browserPagesByWorkspace: Record<string, readonly BrowserPage[] | undefined>
): OpenBrowserPageTarget | null {
  for (const pages of Object.values(browserPagesByWorkspace)) {
    for (const page of pages ?? []) {
      const matches = row.docLocation
        ? browserPageDocLocationsEqual(page.docLocation ?? null, row.docLocation)
        : !page.docLocation &&
          page.url !== '' &&
          normalizeBrowserHistoryUrl(page.url) === row.normalizedUrl
      if (matches) {
        return { worktreeId: page.worktreeId, workspaceId: page.workspaceId, pageId: page.id }
      }
    }
  }
  return null
}

/**
 * The local workspace whose folder holds `filePath`: the deepest one, the active one on a tie.
 * A `file:` history entry records no workspace, so its path is the only clue to its owner.
 */
export function findLocalWorkspaceForFilePath(
  filePath: string,
  workspaces: readonly Worktree[],
  repos: readonly Repo[],
  activeWorktreeId: string | null
): { worktreeId: string; executionHostId: ExecutionHostId } | null {
  const repoById = new Map(repos.map((repo) => [repo.id, repo]))
  let best: { worktreeId: string; executionHostId: ExecutionHostId; depth: number } | null = null
  for (const workspace of workspaces) {
    if (workspace.isArchived || !workspace.path) {
      continue
    }
    const executionHostId = getWorktreeExecutionHostId(workspace, repoById.get(workspace.repoId))
    if (!isLocalExecutionHost(executionHostId) || !isPathInsideOrEqual(workspace.path, filePath)) {
      continue
    }
    const depth = normalizeRuntimePathForComparison(workspace.path).length
    if (
      !best ||
      depth > best.depth ||
      (depth === best.depth && workspace.id === activeWorktreeId)
    ) {
      best = { worktreeId: workspace.id, executionHostId, depth }
    }
  }
  return best && { worktreeId: best.worktreeId, executionHostId: best.executionHostId }
}

/** A workspace's project, resolved like Cmd+J does; folder workspaces have none. */
export function workspaceRepo(workspace: Worktree, repos: readonly Repo[]): Repo | undefined {
  return resolvePaletteRepoForWorktree(
    workspace,
    new Map(repos.map((repo) => [repo.id, repo])),
    new Map(repos.map((repo) => [getRepoHostIdentity(repo), repo]))
  )
}

export type LocalFileLocation = {
  /** The workspace holding the file; absent outside every local workspace. */
  workspace?: {
    name: string
    repo?: Pick<Repo, 'displayName' | 'badgeColor'>
    colorTag?: string | null
  }
  /** Inside the workspace when there is one, else the full path. */
  path: string
}

/** Where a local file lives: its project, workspace and the path inside it, else its full path. */
export function localFileRowLocation(
  row: BrowserAddressBarSuggestion,
  workspaces: readonly Worktree[],
  repos: readonly Repo[],
  activeWorktreeId: string | null
): LocalFileLocation {
  return locateLocalFile(
    localFileRowPath(row),
    row.docLocation?.worktreeId,
    workspaces,
    repos,
    activeWorktreeId
  )
}

/** Locates a file in `ownerId`'s workspace, or else the local workspace whose folder holds it. */
export function locateLocalFile(
  filePath: string,
  ownerId: string | undefined,
  workspaces: readonly Worktree[],
  repos: readonly Repo[],
  activeWorktreeId: string | null
): LocalFileLocation {
  const resolvedOwnerId =
    ownerId ??
    findLocalWorkspaceForFilePath(filePath, workspaces, repos, activeWorktreeId)?.worktreeId
  const owner = workspaces.find((workspace) => workspace.id === resolvedOwnerId)
  const relative = owner && relativePathInsideRoot(owner.path, filePath)
  if (!owner || !relative) {
    return { path: filePath }
  }
  return {
    workspace: {
      name: owner.displayName,
      repo: workspaceRepo(owner, repos),
      colorTag: owner.colorTag
    },
    path: relative
  }
}

/** Open pages, most recently used first. */
export function sortOpenTabsByRecency(
  results: readonly BrowserPaletteSearchResult[]
): BrowserPaletteSearchResult[] {
  return results.toSorted((a, b) => (b.lastActiveAt ?? 0) - (a.lastActiveAt ?? 0))
}

/** Folds rows by displayed title; each fold sits where its first (most recent) row was. */
export function foldByTitle<T>(
  items: readonly T[],
  titleOf: (item: T) => string,
  keyOf: (item: T) => string
): TitleFold<T>[] {
  const folds = new Map<string, TitleFold<T>>()
  for (const item of items) {
    const title = titleOf(item)
    const fold = folds.get(title)
    if (fold) {
      fold.items.push(item)
    } else {
      folds.set(title, { key: keyOf(item), title, items: [item] })
    }
  }
  return [...folds.values()]
}
