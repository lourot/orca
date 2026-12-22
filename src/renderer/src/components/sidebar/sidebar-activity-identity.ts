import {
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { composeWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'

/** Resolve legacy hostless records the same way as the sidebar's host scope. */
export function sidebarActivityIdentity(
  worktree: Worktree,
  repo: Repo | undefined,
  defaultHostId: ExecutionHostId
): string {
  return composeWorktreeHostIdentity(
    getWorktreeExecutionHostId(worktree, repo, defaultHostId),
    worktree.id
  )
}
