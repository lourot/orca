import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../src/shared/execution-host/execution-host'
import type { MobileGitSignal } from '../../../../src/shared/sidebar-list/catalog/mobile-project-sections-contract'
import type { Worktree } from '../workspace-list/workspace-list-types'
import { resolveWorktreeHostId } from './worktree-host-context-labels'
import { getWorktreeRowIdentity } from './worktree-host-row-identity'

export type GitFlags = Pick<MobileGitSignal, 'ahead' | 'dirty'>

/** Match the desktop sweep against live rows before rolling up collapsed projects. */
export function indexMobileGitSignals(
  signals: readonly MobileGitSignal[] | undefined,
  worktrees: readonly Worktree[],
  hosts: ReadonlyMap<string, ExecutionHostId>
) {
  const rows = new Map<string, MobileGitSignal>()
  const projects = new Map<string, GitFlags>()
  if (!signals?.length) {
    return { rows, projects }
  }
  const byId = new Map(signals.map((signal) => [signal.worktreeId, signal]))
  for (const row of worktrees) {
    const signal = byId.get(row.worktreeId)
    if (
      !signal ||
      row.isArchived ||
      row.workspaceKind === 'folder-workspace' ||
      signal.repoId !== row.repoId ||
      signal.instanceId !== row.worktreeInstanceId ||
      resolveWorktreeHostId(row, hosts) !== LOCAL_EXECUTION_HOST_ID
    ) {
      continue
    }
    rows.set(getWorktreeRowIdentity(row), signal)
    if (!signal.dirty && !signal.ahead) {
      continue
    }
    const previous = projects.get(row.repoId)
    projects.set(row.repoId, {
      dirty: signal.dirty || !!previous?.dirty,
      ahead: signal.ahead || !!previous?.ahead
    })
  }
  return { rows, projects }
}
