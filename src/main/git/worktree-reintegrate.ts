import { lstat, readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runWithGitWorktreeOperationLock } from '../../shared/git/worktrees/git-worktree-operation-lock'
import { readGitCommandFailureText } from '../../shared/git/commands/git-command-failure-text'
import { ownerFastForwardArgs } from '../../shared/worktree/base-refs/local-base-branch-fast-forward'
import type {
  WorktreeReintegrationResult,
  WorktreeReintegrationSnapshot
} from '../../shared/worktree/reintegrate'
import { isGitWorktreeMutationInFlight } from './command-runner/git-worktree-mutation-state'
import { gitOptionsForWorktree, type GitRuntimeOptions } from './command-runner/git-runtime-options'
import { gitExecFileAsync } from './command-runner/git-exec-file'
import { resolveGitDir } from './source-control/resolve-git-dir'
import { runWithGitReadCacheInvalidation } from './source-control/git-read-cache-invalidation'

type Checkout = WorktreeReintegrationSnapshot['child']

/** Run the operation using both worktree mutation lanes. */
export async function reintegrateWorktree(
  expected: WorktreeReintegrationSnapshot,
  options: GitRuntimeOptions,
  resolveAgain: () => Promise<WorktreeReintegrationSnapshot | null>
): Promise<WorktreeReintegrationResult> {
  const { child, parent } = expected
  const [first, second] = [child.path, parent.path].sort()
  const run = (checkout: Checkout, args: string[], canStart?: () => boolean) =>
    gitExecFileAsync(args, {
      ...gitOptionsForWorktree(checkout.path, options),
      admissionTier: 'interactive',
      terminationBarrier: true,
      canStart
    })
  const output = async (checkout: Checkout, args: string[]) =>
    (await run(checkout, args)).stdout.trim()
  const matchesCheckout = async (checkout: Checkout) =>
    (await output(checkout, ['symbolic-ref', '-q', 'HEAD'])) === checkout.ref &&
    (await output(checkout, ['rev-parse', '--verify', 'HEAD'])) === checkout.oid
  const assertReady = async (checkout: Checkout) => {
    if (!(await matchesCheckout(checkout))) {
      throw new Error('The checked-out branch or commit changed. Reopen the action to review it.')
    }
    const gitDir = await resolveGitDir(checkout.path, options)
    const markers = [
      'MERGE_HEAD',
      'CHERRY_PICK_HEAD',
      'REVERT_HEAD',
      'BISECT_START',
      'sequencer',
      'rebase-merge',
      'rebase-apply'
    ]
    const busy = await Promise.all(
      markers.map(async (marker) => {
        try {
          await lstat(join(gitDir, marker))
          return true
        } catch (error) {
          if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
            return false
          }
          throw error
        }
      })
    )
    if (busy.some(Boolean) || (await isGitWorktreeMutationInFlight(checkout.path, options))) {
      throw new Error(
        `Finish the Git operation in ${checkout.ref.slice('refs/heads/'.length)} first.`
      )
    }
    if (
      await output(checkout, [
        '--no-optional-locks',
        'status',
        '--porcelain',
        '--untracked-files=normal',
        '--ignore-submodules=none'
      ])
    ) {
      throw new Error(
        `Commit or stash changes in ${checkout.ref.slice('refs/heads/'.length)} first.`
      )
    }
  }
  const detail = (error: unknown) => readGitCommandFailureText(error).slice(0, 1200)
  const stillOnBranch = (gitDir: string, ref: string) => () =>
    readFileSync(join(gitDir, 'HEAD'), 'utf8').trimEnd() === `ref: ${ref}`

  return runWithGitWorktreeOperationLock(first, undefined, () =>
    runWithGitWorktreeOperationLock(second, undefined, () =>
      runWithGitReadCacheInvalidation(async (): Promise<WorktreeReintegrationResult> => {
        let mergeBase: string
        try {
          const current = await resolveAgain()
          const same = (left: Checkout, right: Checkout) =>
            left.path === right.path && left.ref === right.ref && left.oid === right.oid
          if (
            !current ||
            current.baseRef !== expected.baseRef ||
            !same(current.child, child) ||
            !same(current.parent, parent)
          ) {
            throw new Error(
              'The followed branch or a checkout changed. Reopen the action to review it.'
            )
          }
          await Promise.all([assertReady(child), assertReady(parent)])
          if (child.oid === parent.oid) {
            return { status: 'up_to_date' }
          }
          mergeBase = await output(child, ['merge-base', child.oid, parent.oid])
          if (!mergeBase) {
            throw new Error('No common Git history was found.')
          }
          if (parent.ref.includes('=')) {
            throw new Error('The parent branch name contains an unsupported character (=).')
          }
          if (mergeBase !== parent.oid) {
            // Git may overwrite ignored files during checkout or while replaying a commit.
            const ignored = (
              await run(child, [
                'ls-files',
                '--others',
                '--ignored',
                '--exclude-standard',
                '--directory',
                '-z'
              ])
            ).stdout
            if (ignored) {
              const normalize = (path: string) => {
                const trimmed = path.replace(/\/$/, '')
                return process.platform === 'linux' ? trimmed : trimmed.toLowerCase()
              }
              const ignoredPaths = ignored.split('\0').filter(Boolean).map(normalize)
              const changes = await Promise.all([
                run(child, [
                  'diff',
                  '--name-only',
                  '--no-renames',
                  '--diff-filter=ACMRT',
                  '-z',
                  child.oid,
                  parent.oid
                ]),
                run(child, [
                  'log',
                  '--format=',
                  '--name-only',
                  '--no-renames',
                  '--diff-filter=ACMRT',
                  '--full-history',
                  '-m',
                  '-z',
                  `${mergeBase}..${child.oid}`
                ])
              ])
              const collision = changes
                .flatMap(({ stdout }) => stdout.split('\0'))
                .filter(Boolean)
                .some((path) => {
                  const tracked = normalize(path)
                  return ignoredPaths.some(
                    (ignoredPath) =>
                      tracked === ignoredPath ||
                      tracked.startsWith(`${ignoredPath}/`) ||
                      ignoredPath.startsWith(`${tracked}/`)
                  )
                })
              if (collision) {
                throw new Error('The rebase could overwrite ignored files in the child worktree.')
              }
            }
          }
        } catch (error) {
          return { status: 'blocked', detail: detail(error) }
        }

        if (mergeBase !== parent.oid) {
          const gitDir = await resolveGitDir(child.path, options)
          try {
            await assertReady(child)
            await run(
              child,
              [
                '-c',
                'rebase.updateRefs=false',
                '-c',
                'core.hooksPath=/dev/null',
                'rebase',
                '--no-autostash',
                '--no-autosquash',
                '--no-fork-point',
                '--rebase-merges',
                parent.oid
              ],
              stillOnBranch(gitDir, child.ref)
            )
          } catch (error) {
            try {
              const readMarker = async (name: string) =>
                (await readFile(join(gitDir, 'rebase-merge', name), 'utf8')).trim()
              const markers = await Promise.all(
                ['head-name', 'orig-head', 'onto'].map((name) => readMarker(name).catch(() => null))
              )
              // A failed spawn needs no abort. A paused rebase must belong to this invocation.
              if (
                markers[0] === child.ref &&
                markers[1] === child.oid &&
                markers[2] === parent.oid
              ) {
                await run(child, ['-c', 'core.hooksPath=/dev/null', 'rebase', '--abort'])
              }
              await assertReady(child)
              return { status: 'rebase_restored', detail: detail(error) }
            } catch (recoveryError) {
              return { status: 'rebase_recovery_needed', detail: detail(recoveryError) }
            }
          }
        }

        try {
          const childTip = await output(child, ['rev-parse', '--verify', 'HEAD'])
          await assertReady({ ...child, oid: childTip })
          await run(child, ['merge-base', '--is-ancestor', parent.oid, childTip])
          await assertReady(parent)
          if (parent.oid !== childTip) {
            const gitDir = await resolveGitDir(parent.path, options)
            await run(
              parent,
              ownerFastForwardArgs(parent.ref.slice('refs/heads/'.length), childTip),
              stillOnBranch(gitDir, parent.ref)
            )
          }
          if (
            !(await matchesCheckout({ ...parent, oid: childTip })) ||
            !(await matchesCheckout({ ...child, oid: childTip }))
          ) {
            throw new Error('The final branch tips could not be verified.')
          }
          return { status: 'updated' }
        } catch (error) {
          return { status: 'parent_failed', detail: detail(error) }
        }
      })
    )
  )
}
