import { execFile } from 'node:child_process'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorktreeReintegrationSnapshot } from '../../shared/worktree/reintegrate'
import { gitExecFileAsync } from './command-runner/git-exec-file'
import { reintegrateWorktree } from './worktree-reintegrate'

vi.mock('./command-runner/git-exec-file', () => ({ gitExecFileAsync: vi.fn() }))
vi.mock('./source-control/git-read-cache-invalidation', () => ({
  runWithGitReadCacheInvalidation: (run: () => unknown) => run()
}))

const execFileAsync = promisify(execFile)
let root = ''
let parent = ''
let child = ''

function git(args: string[], cwd = parent) {
  return execFileAsync('git', args, {
    cwd,
    env: {
      ...process.env,
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(root, 'empty-config')
    }
  })
}

async function commit(cwd: string, name: string, value: string) {
  await writeFile(join(cwd, name), value)
  await git(['add', '--', name], cwd)
  await git(['commit', '-qm', value], cwd)
}

async function tip(cwd: string) {
  return (await git(['rev-parse', 'HEAD'], cwd)).stdout.trim()
}

async function snapshot(): Promise<WorktreeReintegrationSnapshot> {
  return {
    childWorktreeId: `repo::${child}`,
    baseRef: 'refs/heads/parent',
    child: { path: child, ref: 'refs/heads/child', oid: await tip(child) },
    parent: { path: parent, ref: 'refs/heads/parent', oid: await tip(parent) }
  }
}

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'orca-reintegration-')))
  parent = join(root, 'parent')
  child = join(root, 'child')
  await writeFile(join(root, 'empty-config'), '')
  await git(['init', '-q', parent], root)
  await git(['symbolic-ref', 'HEAD', 'refs/heads/parent'])
  await git(['config', 'user.name', 'Test'])
  await git(['config', 'user.email', 'test@example.invalid'])
  await commit(parent, 'shared', 'common\n')
  await git(['worktree', 'add', '-qb', 'child', child])
  vi.mocked(gitExecFileAsync).mockImplementation((args, options) => git(args, options.cwd))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('reintegrating real worktrees', () => {
  it.each(['diverged', 'ahead', 'behind', 'equal'] as const)(
    'leaves both checkouts at the same tip when %s',
    async (state) => {
      if (state === 'diverged' || state === 'ahead') {
        await commit(child, 'child-change', 'child\n')
      }
      if (state === 'diverged' || state === 'behind') {
        await commit(parent, 'parent-change', 'parent\n')
      }
      await git(['branch', 'auxiliary'], child)
      await git(['config', 'rebase.updateRefs', 'true'])
      const expected = await snapshot()
      const result = await reintegrateWorktree(expected, {}, snapshot)
      expect(result).toEqual({ status: state === 'equal' ? 'up_to_date' : 'updated' })
      expect(await tip(parent)).toBe(await tip(child))
      expect((await git(['rev-parse', 'auxiliary'])).stdout.trim()).toBe(expected.child.oid)
      await git(['merge-base', '--is-ancestor', expected.parent.oid, 'HEAD'])
      if (state === 'diverged') {
        expect(await tip(child)).not.toBe(expected.child.oid)
        expect((await git(['rev-parse', 'HEAD^'])).stdout.trim()).toBe(expected.parent.oid)
      }
    }
  )

  it('aborts a conflict and restores the original commits and clean checkout', async () => {
    await commit(parent, 'shared', 'parent\n')
    await commit(child, 'shared', 'child\n')
    const expected = await snapshot()
    expect(await reintegrateWorktree(expected, {}, snapshot)).toMatchObject({
      status: 'rebase_restored'
    })
    expect(await snapshot()).toEqual(expected)
    expect((await git(['status', '--porcelain'], child)).stdout).toBe('')
    expect((await git(['symbolic-ref', 'HEAD'], child)).stdout.trim()).toBe(expected.child.ref)
  })

  it('keeps the child rebase when the parent blocks the fast-forward and finishes on retry', async () => {
    await commit(child, 'local-cache', 'child\n')
    await commit(parent, '.gitignore', 'local-cache\n')
    await writeFile(join(parent, 'local-cache'), 'private cache')
    const expected = await snapshot()
    expect(await reintegrateWorktree(expected, {}, snapshot)).toMatchObject({
      status: 'parent_failed'
    })
    expect(await tip(parent)).toBe(expected.parent.oid)
    expect(await tip(child)).not.toBe(expected.child.oid)
    await rm(join(parent, 'local-cache'))
    expect(await reintegrateWorktree(await snapshot(), {}, snapshot)).toEqual({ status: 'updated' })
    expect(await tip(parent)).toBe(await tip(child))
  })

  it('refuses a stale confirmation or dirty checkout before mutating either tip', async () => {
    await commit(child, 'child-change', 'child\n')
    const expected = await snapshot()
    expect(
      await reintegrateWorktree(expected, {}, async () => ({
        ...expected,
        baseRef: 'refs/heads/other'
      }))
    ).toMatchObject({ status: 'blocked' })
    await writeFile(join(parent, 'untracked'), 'local edits')
    expect(await reintegrateWorktree(expected, {}, snapshot)).toMatchObject({ status: 'blocked' })
    expect(await snapshot()).toEqual(expected)
  })

  it('protects an ignored child file that the parent tracks', async () => {
    await commit(child, '.gitignore', 'local-cache\n')
    await commit(parent, 'local-cache', 'tracked\n')
    await writeFile(join(child, 'local-cache'), 'local cache')
    const expected = await snapshot()
    expect(await reintegrateWorktree(expected, {}, snapshot)).toMatchObject({ status: 'blocked' })
    expect(await snapshot()).toEqual(expected)
  })

  it('protects an ignored child file tracked only in a replayed commit', async () => {
    await commit(child, 'local-cache', 'tracked in the middle\n')
    await git(['rm', 'local-cache'], child)
    await writeFile(join(child, '.gitignore'), 'local-cache\n')
    await git(['add', '.gitignore'], child)
    await git(['commit', '-qm', 'Ignore local-cache'], child)
    await commit(parent, 'parent-change', 'parent\n')
    await writeFile(join(child, 'local-cache'), 'local cache')
    const expected = await snapshot()
    expect(await reintegrateWorktree(expected, {}, snapshot)).toMatchObject({ status: 'blocked' })
    expect(await snapshot()).toEqual(expected)
  })

  it('refuses a busy checkout and unrelated history without moving a branch', async () => {
    await git(['bisect', 'start'], parent)
    const busy = await snapshot()
    expect(await reintegrateWorktree(busy, {}, snapshot)).toMatchObject({ status: 'blocked' })
    expect(await snapshot()).toEqual(busy)
    await git(['bisect', 'reset'], parent)
    const tree = (await git(['rev-parse', 'HEAD^{tree}'])).stdout.trim()
    const orphan = (await git(['commit-tree', tree, '-m', 'Unrelated head'])).stdout.trim()
    await git(['reset', '--hard', orphan], parent)
    const unrelated = await snapshot()
    expect(await reintegrateWorktree(unrelated, {}, snapshot)).toMatchObject({ status: 'blocked' })
    expect(await snapshot()).toEqual(unrelated)
  })
})
