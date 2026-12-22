// Real Git pins the cat-file output this probe trusts: only its `missing` answer may clear a base.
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
import {
  createMissingBaseRefReconciler,
  probeBaseRefsWithGit,
  type BaseRefPresence
} from './worktree-missing-base-ref-reconcile'

const execFileAsync = promisify(execFile)

installRealWorkerThreadChildProcesses()

let scratchDir = ''
let repoPath = ''
let head = ''

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd })
  return stdout
}

type Metas = Partial<Record<ExecutionHostId, Record<string, Pick<WorktreeMeta, 'baseRef'>>>>

function repo(overrides: Partial<Repo> = {}): Repo {
  return {
    id: 'repo-1',
    path: repoPath,
    displayName: 'repo',
    badgeColor: '',
    addedAt: 1,
    ...overrides
  }
}

function createStore(repos: Repo[], metas: Metas) {
  return {
    getRepos: () => repos,
    getSettings: () => ({}),
    getAllWorktreeMetaForHost: (hostId: ExecutionHostId) => metas[hostId] ?? {},
    setWorktreeMeta: (
      target: { id: string; hostId: ExecutionHostId },
      meta: Pick<WorktreeMeta, 'baseRef'>
    ) => Object.assign(metas[target.hostId]?.[target.id] ?? {}, meta)
  }
}

beforeEach(async () => {
  scratchDir = await realpath(await mkdtemp(join(tmpdir(), 'orca-missing-base-ref-')))
  repoPath = join(scratchDir, 'repo')
  await mkdir(repoPath, { recursive: true })
  await git(['init', '-q', '-b', 'main'], repoPath)
  await git(['config', 'user.email', 'reconcile@example.invalid'], repoPath)
  await git(['config', 'user.name', 'Base Reconcile'], repoPath)
  await git(['config', 'maintenance.auto', 'false'], repoPath)
  await git(['config', 'gc.auto', '0'], repoPath)
  await writeFile(join(repoPath, 'seed.txt'), 'seed\n')
  await git(['add', '-A'], repoPath)
  await git(['commit', '-qm', 'seed'], repoPath)
  await git(['branch', 'kept'], repoPath)
  await git(['update-ref', 'refs/remotes/origin/main', 'HEAD'], repoPath)
  head = (await git(['rev-parse', 'HEAD'], repoPath)).trim()
})

afterEach(async () => {
  await removeTree(scratchDir)
})

describe('missing base ref reconcile', () => {
  it('probes each base spelling against real Git', async () => {
    const refs = [
      'kept',
      'refs/heads/kept',
      'origin/main',
      head.slice(0, 10),
      'gone',
      'refs/heads/gone',
      'origin/gone',
      'two words'
    ]

    const presence = await probeBaseRefsWithGit(repoPath, refs, {})

    expect(Object.fromEntries(presence)).toEqual({
      kept: 'present',
      'refs/heads/kept': 'present',
      'origin/main': 'present',
      [head.slice(0, 10)]: 'present',
      gone: 'absent',
      'refs/heads/gone': 'absent',
      'origin/gone': 'absent',
      'two words': 'unknown'
    })
  })

  it('clears only bases Git proved missing, then notifies once', async () => {
    const metas: Metas = {
      local: {
        'repo-1::/a': { baseRef: 'refs/heads/gone' },
        'repo-1::/b': { baseRef: 'kept' },
        'repo-1::/c': { baseRef: 'unprobed' },
        'repo-other::/d': { baseRef: 'refs/heads/gone' }
      }
    }
    const notify = vi.fn()
    const reconcile = createMissingBaseRefReconciler({
      probe: async (_path, refs) =>
        new Map(
          refs.map((ref): [string, BaseRefPresence] => [
            ref,
            ref === 'refs/heads/gone' ? 'absent' : ref === 'kept' ? 'present' : 'unknown'
          ])
        )
    })

    await reconcile(createStore([repo()], metas), repo(), notify)

    expect(metas.local).toEqual({
      'repo-1::/a': { baseRef: undefined },
      'repo-1::/b': { baseRef: 'kept' },
      'repo-1::/c': { baseRef: 'unprobed' },
      'repo-other::/d': { baseRef: 'refs/heads/gone' }
    })
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('keeps a base the user changed while Git was probing', async () => {
    const metas: Metas = { local: { 'repo-1::/a': { baseRef: 'gone' } } }
    const reconcile = createMissingBaseRefReconciler({
      probe: async () => {
        metas.local!['repo-1::/a'] = { baseRef: 'kept' }
        return new Map([['gone', 'absent' as const]])
      }
    })

    await reconcile(createStore([repo()], metas), repo(), vi.fn())

    expect(metas.local).toEqual({ 'repo-1::/a': { baseRef: 'kept' } })
  })

  it('probes a repo at most once per interval and never SSH, paired-host or folder repos', async () => {
    let clock = 0
    const probe = vi.fn(async () => new Map<string, BaseRefPresence>())
    const reconcile = createMissingBaseRefReconciler({ probe, now: () => clock, intervalMs: 1000 })
    const metas: Metas = {
      local: { 'repo-1::/a': { baseRef: 'gone' } },
      'runtime:paired': { 'repo-2::/b': { baseRef: 'gone' } }
    }
    const store = createStore([repo()], metas)

    await reconcile(store, repo(), vi.fn())
    clock = 999
    await reconcile(store, repo(), vi.fn())
    await reconcile(store, repo({ connectionId: 'box' }), vi.fn())
    await reconcile(store, repo({ kind: 'folder' }), vi.fn())
    await reconcile(store, repo({ id: 'repo-2', executionHostId: 'runtime:paired' }), vi.fn())
    clock = 1000
    await reconcile(store, repo(), vi.fn())

    expect(probe).toHaveBeenCalledTimes(2)
  })
})
