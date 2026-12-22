import {
  getRepoExecutionHostId,
  isRepoOnCatalogHost,
  type ExecutionHostId
} from '../shared/execution-host/execution-host'
import { isFolderRepo } from '../shared/repository/repo-kind'
import { planBaseRefRetargets } from '../shared/worktree/base-ref-retarget'
import {
  hostWorktreeTarget,
  type HostWorktreeTarget
} from '../shared/worktree/host-qualified-identity'
import { splitWorktreeId } from '../shared/worktree/id'
import { areWorktreePathsEqual } from './git/worktrees/catalog/worktree-path-comparison'
import {
  onLocalBranchDeleted,
  type LocalBranchDeletedEvent
} from './git/local-branch-deletion-events'
import type { Repo } from '../shared/repository/repo-types'
import type { WorktreeMeta } from '../shared/worktree/meta-types'

type BaseRefRetargetStore = {
  getRepos(): readonly Pick<Repo, 'id' | 'path' | 'kind' | 'connectionId' | 'executionHostId'>[]
  getAllWorktreeMetaForHost(hostId: ExecutionHostId): Record<string, Pick<WorktreeMeta, 'baseRef'>>
  setWorktreeMeta(target: HostWorktreeTarget, meta: Pick<WorktreeMeta, 'baseRef'>): unknown
}

/**
 * Move every worktree based on a branch Orca just deleted, before the removal path purges the deleted
 * worktree's metadata and publishes the change, so the renderer sees the new base in that same refresh.
 */
export function retargetBaseRefsForDeletedBranch(
  store: BaseRefRetargetStore,
  event: LocalBranchDeletedEvent
): Set<string> {
  const changedRepoIds = new Set<string>()
  // Only this process's own checkouts: SSH and paired-host repos run Git elsewhere, against their own branches.
  const repos = store
    .getRepos()
    .filter(
      (repo) =>
        !isFolderRepo(repo) &&
        isRepoOnCatalogHost(repo) &&
        areWorktreePathsEqual(repo.path, event.repoPath)
    )
  for (const repo of repos) {
    const hostId = getRepoExecutionHostId(repo)
    const repoMetas = Object.entries(store.getAllWorktreeMetaForHost(hostId)).filter(
      ([worktreeId]) => splitWorktreeId(worktreeId)?.repoId === repo.id
    )
    const removedPath = event.removedWorktreePath
    const removed = removedPath
      ? repoMetas.find(([worktreeId]) => {
          const path = splitWorktreeId(worktreeId)?.worktreePath
          return path !== undefined && areWorktreePathsEqual(path, removedPath)
        })
      : undefined
    const retargets = planBaseRefRetargets({
      deletedBranch: event.branchName,
      removedWorktreeId: removed?.[0],
      removedBaseRef: removed?.[1].baseRef,
      candidates: repoMetas.map(([worktreeId, meta]) => ({
        worktreeId,
        baseRef: meta.baseRef
      }))
    })
    for (const { worktreeId, baseRef } of retargets) {
      store.setWorktreeMeta(hostWorktreeTarget({ id: worktreeId, hostId }), { baseRef })
      console.info(
        `[worktrees] Base branch "${event.branchName}" was deleted; ${worktreeId} now compares against ${baseRef ?? 'the repo default'}`
      )
      changedRepoIds.add(repo.id)
    }
  }
  return changedRepoIds
}

let uninstallCurrent: (() => void) | null = null

/**
 * Git deletes branches below every caller, so one subscription serves the process; the newest runtime with
 * a store replaces the previous one, which also covers a store swapped by a profile switch.
 */
export function installBaseRefRetargetOnBranchDeletion(
  store:
    | (Omit<BaseRefRetargetStore, 'getAllWorktreeMetaForHost'> &
        Partial<Pick<BaseRefRetargetStore, 'getAllWorktreeMetaForHost'>>)
    | null,
  // Removal publishes its own change, but a force-deleted preserved branch publishes nothing.
  notify: (repoId: string) => void
): () => void {
  const getAllWorktreeMetaForHost = store?.getAllWorktreeMetaForHost?.bind(store)
  // A storeless runtime (tests, tooling) must not unsubscribe the real one.
  if (!store || !getAllWorktreeMetaForHost) {
    return () => {}
  }
  uninstallCurrent?.()
  const unsubscribe = onLocalBranchDeleted((event) => {
    const changedRepoIds = retargetBaseRefsForDeletedBranch(
      {
        getRepos: () => store.getRepos(),
        getAllWorktreeMetaForHost,
        setWorktreeMeta: (target, meta) => store.setWorktreeMeta(target, meta)
      },
      event
    )
    for (const repoId of changedRepoIds) {
      notify(repoId)
    }
  })
  const uninstall = (): void => {
    unsubscribe()
    if (uninstallCurrent === uninstall) {
      uninstallCurrent = null
    }
  }
  uninstallCurrent = uninstall
  return uninstall
}
