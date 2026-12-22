import { realpath } from 'node:fs/promises'
import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import {
  getRepoExecutionHostId,
  getRepoRoutingConnectionId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../shared/execution-host/execution-host'
import { isGitRepoKind } from '../../../../shared/repository/repo-kind'
import { isFullGitCommitOid } from '../../../../shared/source-control/decisions/source-control-base-ref-resolution'
import { resolveWorktreeAddBaseRef } from '../../../../shared/worktree/base-refs/base-ref'
import { splitWorktreeId } from '../../../../shared/worktree/id'
import type {
  WorktreeReintegrationResult,
  WorktreeReintegrationSnapshot
} from '../../../../shared/worktree/reintegrate'
import { getDefaultBaseRefAsync as getBaseRefDefault } from '../../../git/refs/resolution/repo-default-base-ref'
import { isShowRefNoMatchError } from '../../../../shared/git/refs/git-show-ref-no-match'
import { gitExecFileAsync } from '../../../git/command-runner/git-exec-file'
import { readTranslatedWorktreeGraph } from '../../../git/worktrees/catalog/worktree-list-reader'
import { areWorktreePathsEqual } from '../../../git/worktrees/catalog/worktree-path-comparison'
import { reintegrateWorktree } from '../../../git/worktree-reintegrate'
import { getLocalGitOptionsForRepo } from '../../worktrees/local-worktree-runtime-options'
import type { Store } from '../../../persistence/loading-store/store'
import { blockedWslDistroForPath } from '../../../wsl/filesystem/wsl-unc-access-gate'

async function resolveReintegration(store: Store, childWorktreeId: string) {
  const parsed = typeof childWorktreeId === 'string' && splitWorktreeId(childWorktreeId)
  if (!parsed) {
    return null
  }
  const repo = store
    .getRepos()
    .find(
      (entry) =>
        entry.id === parsed.repoId && getRepoExecutionHostId(entry) === LOCAL_EXECUTION_HOST_ID
    )
  if (!repo || !isGitRepoKind(repo) || getRepoRoutingConnectionId(repo)) {
    return null
  }
  const options = getLocalGitOptionsForRepo(store, repo)
  if (await blockedWslDistroForPath(repo.path, options.wslDistro)) {
    return null
  }
  const worktrees = await readTranslatedWorktreeGraph(repo.path, options)
  const child = worktrees.find((entry) => areWorktreePathsEqual(entry.path, parsed.worktreePath))
  if (
    !child ||
    child.isMainWorktree ||
    child.isBare ||
    child.prunable ||
    !child.branch.startsWith('refs/heads/') ||
    !isFullGitCommitOid(child.head)
  ) {
    return null
  }
  const childBase = store
    .getWorktreeMetaForHost(childWorktreeId, LOCAL_EXECUTION_HOST_ID)
    ?.baseRef?.trim()
  const candidates = new Set(
    [
      childBase && !isFullGitCommitOid(childBase) ? childBase : undefined,
      repo.worktreeBaseRef?.trim()
    ].filter((ref): ref is string => Boolean(ref))
  )
  const resolveBase = async (ref: string) => {
    if (ref.startsWith('-')) {
      return null
    }
    const exists = async (candidate: string) => {
      try {
        const { stdout } = await gitExecFileAsync(
          ['rev-parse', '--verify', '--quiet', '--end-of-options', `${candidate}^{commit}`],
          { cwd: child.path, ...options }
        )
        if (!isFullGitCommitOid(stdout.trim())) {
          throw new Error('Git did not return a valid base commit.')
        }
        return true
      } catch (error) {
        if (isShowRefNoMatchError(error)) {
          return false
        }
        throw error
      }
    }
    const qualified = await resolveWorktreeAddBaseRef(ref, exists)
    return (await exists(qualified)) ? qualified : null
  }
  let baseRef: string | null = null
  for (const candidate of candidates) {
    baseRef = await resolveBase(candidate)
    if (baseRef) {
      break
    }
  }
  if (!baseRef) {
    const defaultBase = await getBaseRefDefault(repo.path, options)
    baseRef = defaultBase ? await resolveBase(defaultBase) : null
  }
  if (!baseRef?.startsWith('refs/heads/') || baseRef === child.branch) {
    return null
  }
  const parents = worktrees.filter(
    (entry) => entry.branch === baseRef && !entry.isBare && !entry.prunable
  )
  const parent = parents.length === 1 ? parents[0] : undefined
  if (!parent || !isFullGitCommitOid(parent.head)) {
    return null
  }
  const [childPath, parentPath] = await Promise.all([realpath(child.path), realpath(parent.path)])
  if (areWorktreePathsEqual(childPath, parentPath)) {
    return null
  }
  const snapshot: WorktreeReintegrationSnapshot = {
    childWorktreeId,
    baseRef,
    child: { path: childPath, ref: child.branch, oid: child.head },
    parent: { path: parentPath, ref: parent.branch, oid: parent.head }
  }
  return { snapshot, options }
}

/** Keep checkout routing and confirmation validation in main. */
export function registerWorktreeReintegrationHandlers(
  store: Store,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'git:prepareWorktreeReintegration',
    async (_event, childWorktreeId: string) =>
      (await resolveReintegration(store, childWorktreeId))?.snapshot ?? null
  )
  ipc.handle(
    'git:reintegrateWorktree',
    async (
      _event,
      expected: WorktreeReintegrationSnapshot
    ): Promise<WorktreeReintegrationResult> => {
      const current = await resolveReintegration(store, expected?.childWorktreeId)
      const same = (key: 'parent' | 'child') =>
        current?.snapshot[key].path === expected[key]?.path &&
        current.snapshot[key].ref === expected[key]?.ref &&
        current.snapshot[key].oid === expected[key]?.oid
      if (
        !current ||
        current.snapshot.baseRef !== expected.baseRef ||
        !same('child') ||
        !same('parent')
      ) {
        return {
          status: 'blocked',
          detail: 'The followed branch or a checkout changed. Reopen the action to review it.'
        }
      }
      return reintegrateWorktree(current.snapshot, current.options, async () => {
        const fresh = await resolveReintegration(store, current.snapshot.childWorktreeId)
        return fresh && fresh.options.wslDistro === current.options.wslDistro
          ? fresh.snapshot
          : null
      })
    }
  )
}
