import { execFileSync } from 'node:child_process'
import { mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createWorktreePreparationLockReason } from '../../shared/worktree/creation/create-preparation'
import { prepareWorktreeCreateCheckout } from './worktrees/creation/worktree-create-preparation'
import { refreshPreparedWorktreeTip } from './worktrees/creation/worktree-preparation-tip-refresh'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

/** Entries whose mtime second is not older than the index's: Git must re-read them on next refresh. */
async function racilyCleanEntries(worktreePath: string): Promise<number> {
  const indexPath = git(worktreePath, [
    'rev-parse',
    '--path-format=absolute',
    '--git-path',
    'index'
  ])
  const indexSecond = Math.floor((await stat(indexPath)).mtimeMs / 1000)
  return git(worktreePath, ['ls-files', '--debug'])
    .split('\n')
    .map((line) => /^\s+mtime: (\d+):/.exec(line)?.[1])
    .filter((second) => second !== undefined && Number(second) >= indexSecond).length
}

describe('prepared checkout index settle', () => {
  it.each(['prepare', 'tip refresh'] as const)(
    'leaves no racily clean index entry after %s, so submit does not re-read files',
    async (path) => {
      const root = await realpath(await mkdtemp(join(tmpdir(), 'orca-index-settle-')))
      roots.push(root)
      const repo = join(root, 'repo')
      const prepared = join(root, 'prepared')
      git(root, ['init', '--quiet', repo])
      git(repo, ['symbolic-ref', 'HEAD', 'refs/heads/main'])
      git(repo, ['config', 'user.name', 'Test'])
      git(repo, ['config', 'user.email', 'test@example.com'])
      for (const name of ['a.txt', 'b.txt', 'version.txt']) {
        await writeFile(join(repo, name), `${name}\n`)
      }
      git(repo, ['add', '.'])
      git(repo, ['commit', '--quiet', '-m', 'initial'])
      const base = 'refs/remotes/origin/main'
      git(repo, ['update-ref', base, 'HEAD'])
      const reason = createWorktreePreparationLockReason('index-settle')
      await prepareWorktreeCreateCheckout(repo, prepared, base, reason)
      if (path === 'tip refresh') {
        await writeFile(join(repo, 'version.txt'), 'advanced\n')
        git(repo, ['commit', '--quiet', '-am', 'advanced'])
        git(repo, ['update-ref', base, 'HEAD'])
        await refreshPreparedWorktreeTip(repo, prepared, base, reason)
        expect(git(prepared, ['rev-parse', 'HEAD'])).toBe(git(repo, ['rev-parse', 'HEAD']))
      }
      expect(await racilyCleanEntries(prepared)).toBe(0)
    }
  )
})
