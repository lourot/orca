import {
  getRepoExecutionHostId,
  isRepoOnCatalogHost,
  type ExecutionHostId
} from '../shared/execution-host/execution-host'
import { isFolderRepo } from '../shared/repository/repo-kind'
import type { Repo } from '../shared/repository/repo-types'
import {
  hostWorktreeTarget,
  type HostWorktreeTarget
} from '../shared/worktree/host-qualified-identity'
import { splitWorktreeId } from '../shared/worktree/id'
import type { WorktreeMeta } from '../shared/worktree/meta-types'
import { gitExecFileAsync } from './git/command-runner/git-exec-file'
import { gitExecOptions } from './git/worktrees/worktree-operation-options'
import {
  getLocalProjectWorktreeGitOptions,
  type LocalProjectWorktreeGitOptions
} from './workspaces/execution-host/project-runtime-git-options'
import type { ProjectRuntimeResolutionStore } from './workspaces/execution-host/local-project-runtime-resolution'

const MISSING_BASE_REF_RECONCILE_INTERVAL_MS = 60_000

type MissingBaseRefStore = ProjectRuntimeResolutionStore & {
  getAllWorktreeMetaForHost?: (
    hostId: ExecutionHostId
  ) => Record<string, Pick<WorktreeMeta, 'baseRef'>>
  setWorktreeMeta: (target: HostWorktreeTarget, meta: Pick<WorktreeMeta, 'baseRef'>) => unknown
}

/** `absent` only when Git answered `missing`; anything else it printed, or a failed run, proves nothing. */
export type BaseRefPresence = 'present' | 'absent' | 'unknown'

export type BaseRefProbe = (
  repoPath: string,
  baseRefs: readonly string[],
  options: LocalProjectWorktreeGitOptions
) => Promise<ReadonlyMap<string, BaseRefPresence>>

// cat-file reads one revision per stdin line, so a ref with whitespace could split or forge a line.
const isProbeableRef = (ref: string): boolean => !/\s/.test(ref)

/** One `git cat-file --batch-check` resolves every base, including bare names and short object ids. */
export const probeBaseRefsWithGit: BaseRefProbe = async (repoPath, baseRefs, options) => {
  const presence = new Map<string, BaseRefPresence>(baseRefs.map((ref) => [ref, 'unknown']))
  const probeable = baseRefs.filter(isProbeableRef)
  if (probeable.length === 0) {
    return presence
  }
  let stdout: string
  try {
    ;({ stdout } = await gitExecFileAsync(['cat-file', '--batch-check'], {
      ...gitExecOptions(repoPath, options),
      stdin: `${probeable.map((ref) => `${ref}^{commit}`).join('\n')}\n`
    }))
  } catch {
    return presence
  }
  const lines = stdout.split('\n').map((line) => line.trim())
  probeable.forEach((ref, index) => {
    const line = lines[index]
    if (line === `${ref}^{commit} missing`) {
      presence.set(ref, 'absent')
    } else if (line !== undefined && /^[0-9a-f]{40,64} commit /.test(line)) {
      presence.set(ref, 'present')
    }
  })
  return presence
}

/**
 * Catch base branches deleted outside Orca (`git branch -D`, a pruned fetch after a merged PR). The deleted
 * worktree's own base is unknown by then, so these overrides are cleared and the repo default applies.
 */
export function createMissingBaseRefReconciler(
  options: {
    probe?: BaseRefProbe
    now?: () => number
    intervalMs?: number
  } = {}
) {
  const probe = options.probe ?? probeBaseRefsWithGit
  const now = options.now ?? Date.now
  const intervalMs = options.intervalMs ?? MISSING_BASE_REF_RECONCILE_INTERVAL_MS
  const lastStartByRepo = new Map<string, number>()
  const inFlight = new Set<string>()

  return async function reconcileMissingBaseRefs(
    store: MissingBaseRefStore,
    repo: Repo,
    notify: (repoId: string) => void
  ): Promise<void> {
    // SSH and paired-host repos run Git elsewhere; their own host reconciles them.
    const getAllWorktreeMetaForHost = store.getAllWorktreeMetaForHost?.bind(store)
    if (isFolderRepo(repo) || !isRepoOnCatalogHost(repo) || !getAllWorktreeMetaForHost) {
      return
    }
    const hostId = getRepoExecutionHostId(repo)
    const key = `${repo.id}\0${hostId}`
    const startedAt = lastStartByRepo.get(key)
    if (inFlight.has(key) || (startedAt !== undefined && now() - startedAt < intervalMs)) {
      return
    }
    const readBaseRefs = (): Map<string, string> => {
      const baseRefs = new Map<string, string>()
      for (const [worktreeId, meta] of Object.entries(getAllWorktreeMetaForHost(hostId))) {
        const baseRef = meta.baseRef?.trim()
        if (baseRef && splitWorktreeId(worktreeId)?.repoId === repo.id) {
          baseRefs.set(worktreeId, baseRef)
        }
      }
      return baseRefs
    }
    // Throttle before the read too, so repos without overrides don't walk all metadata on every listing.
    lastStartByRepo.set(key, now())
    const probed = readBaseRefs()
    if (probed.size === 0) {
      return
    }
    inFlight.add(key)
    try {
      const presence = await probe(
        repo.path,
        [...new Set(probed.values())],
        getLocalProjectWorktreeGitOptions(store, repo)
      )
      let changed = false
      // Re-read and judge each current value: a base changed while Git ran is cleared only if Git proved it missing too.
      for (const [worktreeId, baseRef] of readBaseRefs()) {
        if (presence.get(baseRef) !== 'absent') {
          continue
        }
        store.setWorktreeMeta(hostWorktreeTarget({ id: worktreeId, hostId }), {
          baseRef: undefined
        })
        console.info(
          `[worktrees] Base ref "${baseRef}" no longer exists; ${worktreeId} now compares against the repo default`
        )
        changed = true
      }
      if (changed) {
        notify(repo.id)
      }
    } finally {
      inFlight.delete(key)
    }
  }
}

/** Process-wide throttle state: scans of one repo arrive from every listing path. */
export const reconcileMissingBaseRefs = createMissingBaseRefReconciler()
