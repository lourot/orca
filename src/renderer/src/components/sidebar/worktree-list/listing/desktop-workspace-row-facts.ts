import { isWorktreeRetiredByRemoval } from '../../../../../../shared/worktree/removal/removal-visibility'
import {
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { TerminalTab } from '../../../../../../shared/workspace-layout/terminal-tab-types'
import type { WorkspaceRowFactReader } from '../../../../../../shared/workspace-view/workspace-row-filters'
import {
  isAutomationGeneratedWorkspace,
  isCliCreatedWorkspace,
  isDefaultBranchWorkspace,
  isDetachedHeadWorkspace
} from '../../../../../../shared/worktree/visibility/workspace-kinds'
import { isWorkspaceOwnedBySomeoneElse } from '../../../../../../shared/workspace-view/workspace-creator-visibility'
import { parseWorkspaceKey } from '../../../../../../shared/workspace/identity/workspace-scope'
import type { Worktree } from '../../../../../../shared/worktree/types'
import {
  hiddenProjectRowFacts,
  type HiddenProjects
} from '../../../../../../shared/project/catalog/hidden-projects'
import { getWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'
import { isInactiveWorkspace } from '@/lib/workspace/activity/worktree-activity-state'
import {
  deriveWorkspaceFolderLabel,
  type WorkspaceTagFacts
} from '../../../../../../shared/workspace-view/workspace-tag-filter'

export type DesktopWorkspaceRowFactInputs = {
  repoMap: ReadonlyMap<string, Repo>
  /** indexHiddenProjects over every repo row; repoMap keeps one row per id. */
  hiddenProjects: HiddenProjects
  defaultHostId: ExecutionHostId
  pairedDeviceIdsByEnvironment: ReadonlyMap<string, string>
  tabsByWorktree: Record<string, Pick<TerminalTab, 'id'>[]> | null
  ptyIdsByTabId: Record<string, string[]> | null
  browserTabsByWorktree?: Record<string, { id: string }[]> | null
  worktreeIdsWithLiveAgent: ReadonlySet<string>
  worktreeIdsWithStructuredChat?: ReadonlySet<string>
  /** Rows in a PTY-rebind grace window; read as unverifiable, never as asleep (#15996). */
  sleepingSweepExemptWorktreeIds?: ReadonlySet<string>
  /** The parent a row nests under; its labels are inherited by the tag filter. */
  lineageParentOf?: (worktree: Worktree) => Worktree | undefined
}

/**
 * Tag facts of `worktree` and every lineage ancestor `parentOf` reaches, so a child answers to its
 * parent's labels. Otherwise a visible untagged child would pull its hidden parent back in.
 */
export function getDesktopWorkspaceTagFacts(
  worktree: Worktree,
  repoMap: ReadonlyMap<string, Pick<Repo, 'path'>>,
  parentOf?: (worktree: Worktree) => Worktree | undefined
): WorkspaceTagFacts {
  const tags: string[] = []
  const derivedLabels: string[] = []
  const seen = new Set<string>()
  for (
    let row: Worktree | undefined = worktree;
    row && !seen.has(getWorktreeHostIdentity(row));
    row = parentOf?.(row)
  ) {
    seen.add(getWorktreeHostIdentity(row))
    tags.push(...(row.tags ?? []))
    // A git worktree's project is its repo checkout; a folder workspace's is its own folder.
    const derived = deriveWorkspaceFolderLabel(
      parseWorkspaceKey(row.id)?.type === 'folder' ? row.path : repoMap.get(row.repoId)?.path
    )
    if (derived) {
      derivedLabels.push(derived)
    }
  }
  return { tags, derivedLabels }
}

export function buildDesktopWorkspaceRowFactReader(
  inputs: DesktopWorkspaceRowFactInputs
): WorkspaceRowFactReader<Worktree> {
  const isFolderWorkspace = (worktree: Worktree): boolean =>
    parseWorkspaceKey(worktree.id)?.type === 'folder'
  const hostId = (worktree: Worktree): ExecutionHostId | null => {
    const repo = inputs.repoMap.get(worktree.repoId)
    return repo ? getWorktreeExecutionHostId(worktree, repo, inputs.defaultHostId) : null
  }
  return {
    isArchived: (worktree) => worktree.isArchived || isWorktreeRetiredByRemoval(worktree),
    ...hiddenProjectRowFacts(inputs.hiddenProjects),
    isFolderWorkspace,
    repoId: (worktree) => worktree.repoId,
    hostId,
    isOtherClient: (worktree) =>
      isWorkspaceOwnedBySomeoneElse(worktree, inputs.pairedDeviceIdsByEnvironment),
    isDefaultBranch: (worktree) =>
      isDefaultBranchWorkspace(worktree, inputs.repoMap.get(worktree.repoId)),
    isAutomationCreated: isAutomationGeneratedWorkspace,
    isCliCreated: isCliCreatedWorkspace,
    isDetachedHead: isDetachedHeadWorkspace,
    isMainWorktree: (worktree) => worktree.isMainWorktree,
    isSleeping: (worktree) =>
      inputs.sleepingSweepExemptWorktreeIds?.has(worktree.id) !== true &&
      isInactiveWorkspace(
        worktree.id,
        inputs.tabsByWorktree,
        inputs.ptyIdsByTabId,
        inputs.browserTabsByWorktree,
        inputs.worktreeIdsWithLiveAgent,
        inputs.worktreeIdsWithStructuredChat
      ),
    tagFacts: (worktree) =>
      getDesktopWorkspaceTagFacts(worktree, inputs.repoMap, inputs.lineageParentOf)
  }
}
