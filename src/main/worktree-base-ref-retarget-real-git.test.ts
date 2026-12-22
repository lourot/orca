// Real Git proves retargeting follows the branch delete Orca actually performed, not the delete it requested.
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExecutionHostId } from '../shared/execution-host/execution-host'
import type { Repo } from '../shared/repository/repo-types'
import { removeTree } from '../shared/file-write/windows-transient-lock-removal'
import type { WorktreeMeta } from '../shared/worktree/meta-types'
import { installRealWorkerThreadChildProcesses } from './worker-thread-child-process/worker-thread-child-process-real.test-fixtures'
import { forceDeleteLocalBranch } from './git/worktrees/removal/worktree-branch-removal'
import { removeWorktree } from './git/worktrees/removal/worktree-removal'
import {
  installBaseRefRetargetOnBranchDeletion,
  retargetBaseRefsForDeletedBranch
} from './worktree-base-ref-retarget'

const execFileAsync = promisify(execFile)

installRealWorkerThreadChildProcesses()

type Metas = Partial<Record<ExecutionHostId, Record<string, Pick<WorktreeMeta, 'baseRef'>>>>

let scratchDir = ''
let repoPath = ''
let featurePath = ''
let uninstall: () => void = () => {}

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd })
  return stdout
}

function createStore(
  repos: Pick<Repo, 'id' | 'path' | 'kind' | 'connectionId' | 'executionHostId'>[],
  metas: Metas
) {
  return {
    getRepos: () => repos,
    getAllWorktreeMetaForHost: (hostId: ExecutionHostId) => metas[hostId] ?? {},
    setWorktreeMeta: (
      target: { id: string; hostId: ExecutionHostId },
      meta: Pick<WorktreeMeta, 'baseRef'>
    ) => Object.assign((metas[target.hostId] ??= {})[target.id] ?? {}, meta)
  }
}

beforeEach(async () => {
  // Canonicalize macOS /var temp paths to match Git's /private/var output.
  scratchDir = await realpath(await mkdtemp(join(tmpdir(), 'orca-base-ref-retarget-')))
  repoPath = join(scratchDir, 'repo')
  featurePath = join(scratchDir, 'workspaces', 'feature-a')
  await mkdir(repoPath, { recursive: true })
  await git(['init', '-q', '-b', 'main'], repoPath)
  await git(['config', 'user.email', 'retarget@example.invalid'], repoPath)
  await git(['config', 'user.name', 'Base Retarget'], repoPath)
  await git(['config', 'maintenance.auto', 'false'], repoPath)
  await git(['config', 'gc.auto', '0'], repoPath)
  await writeFile(join(repoPath, 'seed.txt'), 'seed\n')
  await git(['add', '-A'], repoPath)
  await git(['commit', '-qm', 'seed'], repoPath)
  await git(['worktree', 'add', '-q', featurePath, '-b', 'feature-a'], repoPath)
})

afterEach(async () => {
  uninstall()
  uninstall = () => {}
  await removeTree(scratchDir)
})

describe('worktree base retargeting on branch deletion', () => {
  it('moves a child onto the deleted worktree base when removal deletes the merged branch', async () => {
    const metas: Metas = {
      local: {
        [`repo-1::${featurePath}`]: { baseRef: 'refs/heads/main' },
        'repo-1::/child': { baseRef: 'refs/heads/feature-a' }
      }
    }
    const notify = vi.fn()
    uninstall = installBaseRefRetargetOnBranchDeletion(
      createStore([{ id: 'repo-1', path: repoPath }], metas),
      notify
    )

    const result = await removeWorktree(repoPath, featurePath)

    expect(result.preservedBranch).toBeUndefined()
    expect(metas.local?.['repo-1::/child']?.baseRef).toBe('refs/heads/main')
    expect(notify.mock.calls).toEqual([['repo-1']])
  })

  it('leaves the child alone while an unmerged branch is preserved, then clears it on force-delete', async () => {
    await writeFile(join(featurePath, 'work.txt'), 'work\n')
    await git(['add', '-A'], featurePath)
    await git(['commit', '-qm', 'unmerged work'], featurePath)
    const head = (await git(['rev-parse', 'HEAD'], featurePath)).trim()
    const metas: Metas = {
      local: {
        [`repo-1::${featurePath}`]: { baseRef: 'refs/heads/main' },
        'repo-1::/child': { baseRef: 'feature-a' }
      }
    }
    const notify = vi.fn()
    uninstall = installBaseRefRetargetOnBranchDeletion(
      createStore([{ id: 'repo-1', path: repoPath }], metas),
      notify
    )

    const result = await removeWorktree(repoPath, featurePath, true)

    expect(result.preservedBranch?.branchName).toBe('feature-a')
    expect(metas.local?.['repo-1::/child']?.baseRef).toBe('feature-a')
    expect(notify).not.toHaveBeenCalled()

    await forceDeleteLocalBranch(repoPath, 'feature-a', head)

    expect(metas.local?.['repo-1::/child']).toEqual({ baseRef: undefined })
    // Force-delete publishes no removal of its own, so the retarget must.
    expect(notify.mock.calls).toEqual([['repo-1']])
  })

  it("touches only this host's Git repos at the deleted branch path", () => {
    const metas: Metas = {
      local: {
        'repo-1::/child': { baseRef: 'feature-a' },
        'repo-other::/child': { baseRef: 'feature-a' }
      },
      'ssh:box': { 'repo-ssh::/child': { baseRef: 'feature-a' } },
      'runtime:paired': { 'repo-paired::/child': { baseRef: 'feature-a' } }
    }
    const store = createStore(
      [
        { id: 'repo-1', path: repoPath },
        { id: 'repo-other', path: join(scratchDir, 'other') },
        { id: 'repo-ssh', path: repoPath, connectionId: 'box' },
        { id: 'repo-folder', path: repoPath, kind: 'folder' },
        { id: 'repo-paired', path: repoPath, executionHostId: 'runtime:paired' }
      ],
      metas
    )

    retargetBaseRefsForDeletedBranch(store, { repoPath, branchName: 'feature-a' })

    expect(metas).toEqual({
      local: {
        'repo-1::/child': { baseRef: undefined },
        'repo-other::/child': { baseRef: 'feature-a' }
      },
      'ssh:box': { 'repo-ssh::/child': { baseRef: 'feature-a' } },
      'runtime:paired': { 'repo-paired::/child': { baseRef: 'feature-a' } }
    })
  })
})
