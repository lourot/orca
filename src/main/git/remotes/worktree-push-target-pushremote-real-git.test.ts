import { execFile, execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, expect, it } from 'vitest'
import { getRemoteFetchRefspecs } from '../refs/fork-remotes/fork-remote-refspec'
import { hasBranchConfigUsingRemote, type GitRemoteExec } from './worktree-push-target-cleanup'
import { migrateForkRemoteRefspecsWithExec } from './worktree-push-target-refspec-migration'
import { prepareWorktreePushTargetWithExec } from './worktree-push-target-setup'

const execFileAsync = promisify(execFile)
const tempPaths: string[] = []

afterEach(() => {
  for (const path of tempPaths.splice(0)) {
    rmSync(path, { recursive: true, force: true })
  }
})

function createRealGitRepo(prefix: string): {
  repoPath: string
  git: (...args: string[]) => void
  execGit: GitRemoteExec
} {
  const repoPath = mkdtempSync(join(tmpdir(), prefix))
  tempPaths.push(repoPath)
  const env = { ...process.env, HOME: repoPath, GIT_CONFIG_NOSYSTEM: '1' }
  const git = (...args: string[]): void => {
    execFileSync('git', args, { cwd: repoPath, env, stdio: 'ignore' })
  }
  const execGit: GitRemoteExec = (args, cwd) => execFileAsync('git', args, { cwd, env })
  git('init', '--quiet')
  return { repoPath, git, execGit }
}

it('treats a remote that only a branch pushRemote points to as still in use', async () => {
  const { repoPath, git, execGit } = createRealGitRepo('orca-pushremote-')
  git('remote', 'add', 'pr-alice', 'https://github.com/alice/orca.git')
  // Git prints this key back lowercased: `branch.alice-fix.pushremote pr-alice`.
  git('config', 'branch.alice-fix.pushRemote', 'pr-alice')

  await expect(
    hasBranchConfigUsingRemote(execGit, repoPath, {
      remoteName: 'pr-alice',
      remoteUrl: 'https://github.com/alice/orca.git'
    })
  ).resolves.toBe(true)

  await migrateForkRemoteRefspecsWithExec(
    repoPath,
    'repo-under-test',
    { getAllWorktreeMeta: () => ({}) },
    execGit
  )
  await expect(getRemoteFetchRefspecs(execGit, repoPath, 'pr-alice')).resolves.toEqual([
    '+refs/heads/alice-fix*:refs/remotes/pr-alice/alice-fix*'
  ])
})

it('narrows a reused remote only when Orca created it', async () => {
  const { repoPath, git, execGit } = createRealGitRepo('orca-reused-remote-')
  const wide = '+refs/heads/*:refs/remotes/github/*'
  const custom = '+refs/heads/release/*:refs/remotes/github/release/*'
  const remoteUrl = 'https://github.com/alice/orca.git'
  // A same-repo PR in a clone whose only remote is not named origin reuses that remote.
  git('remote', 'add', 'github', remoteUrl)
  const offline: GitRemoteExec = async (args, cwd) =>
    args[0] === 'fetch' ? { stdout: '' } : execGit(args, cwd)
  const reuse = (branchName: string, createdByOrca: boolean) =>
    prepareWorktreePushTargetWithExec(
      offline,
      repoPath,
      { remoteName: 'pr-alice-orca', branchName, remoteUrl },
      () => createdByOrca
    )

  await reuse('publish/x', false)
  await expect(getRemoteFetchRefspecs(execGit, repoPath, 'github')).resolves.toEqual([wide])
  await expect(execGit(['config', '--get', 'remote.github.tagOpt'], repoPath)).rejects.toThrow()

  git('config', '--replace-all', 'remote.github.fetch', custom)
  await reuse('release/1', false)
  await reuse('a', false)
  await reuse('a', false)
  await expect(getRemoteFetchRefspecs(execGit, repoPath, 'github')).resolves.toEqual([
    custom,
    '+refs/heads/a*:refs/remotes/github/a*'
  ])

  git('config', '--replace-all', 'remote.github.fetch', wide)
  git('config', 'remote.github.orca-created', 'true')
  await reuse('a', false)
  await expect(getRemoteFetchRefspecs(execGit, repoPath, 'github')).resolves.toEqual([
    '+refs/heads/a*:refs/remotes/github/a*'
  ])

  git('config', '--unset', 'remote.github.orca-created')
  git('config', '--replace-all', 'remote.github.fetch', wide)
  await reuse('a', true)
  await expect(getRemoteFetchRefspecs(execGit, repoPath, 'github')).resolves.toEqual([
    '+refs/heads/a*:refs/remotes/github/a*'
  ])
})

it('counts a preserved branch that shares a tag name as existing', async () => {
  const { repoPath, git, execGit } = createRealGitRepo('orca-branch-tag-')
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--allow-empty', '-qm', 'init')
  git('branch', 'release-2.0')
  git('tag', 'release-2.0')
  git('remote', 'add', 'pr-alice', 'https://github.com/alice/orca.git')
  git('config', 'branch.release-2.0.remote', 'pr-alice')

  await expect(
    hasBranchConfigUsingRemote(
      execGit,
      repoPath,
      { remoteName: 'pr-alice', remoteUrl: 'https://github.com/alice/orca.git' },
      { requireExistingBranch: true }
    )
  ).resolves.toBe(true)
})
