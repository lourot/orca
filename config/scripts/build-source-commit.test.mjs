import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runProcess } from '@orca/process-host'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveBuildContributionDate } from './build-identity/build-source-commit.mjs'

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, execFileSync: vi.fn(actual.execFileSync) }
})

const directories = []

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
  vi.clearAllMocks()
})

/** Creates an isolated history without files, signing, hooks or user identity configuration. */
async function repository() {
  const directory = mkdtempSync(join(tmpdir(), 'orca-contribution-date-'))
  directories.push(directory)
  const git = async (args, date = '2026-11-27T23:30:00-07:00') => {
    const result = await runProcess({
      program: 'git',
      args: ['-C', directory, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args],
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Build test',
        GIT_AUTHOR_EMAIL: 'build@example.com',
        GIT_COMMITTER_NAME: 'Build test',
        GIT_COMMITTER_EMAIL: 'build@example.com',
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date
      }
    })
    expect(result.code, result.stderr).toBe(0)
    return result.stdout.trim()
  }
  await git(['init'])
  await git(['symbolic-ref', 'HEAD', 'refs/heads/main'])
  return { directory, git }
}

describe('build contribution date', () => {
  it('skips temp commits and merged side history while preserving the recorded calendar date', async () => {
    const { directory, git } = await repository()
    await git(['commit', '--allow-empty', '-m', 'feat: product change'])
    await git(['checkout', '-b', 'side'])
    await git(['commit', '--allow-empty', '-m', 'feat: side change'], '2026-11-29T12:00:00Z')
    await git(['checkout', 'main'])
    await git(['commit', '--allow-empty', '-m', 'temp: notes'], '2026-11-28T12:00:00Z')
    await git(
      ['merge', '--no-ff', 'side', '-m', 'temp: retain side history'],
      '2026-11-30T12:00:00Z'
    )

    expect(resolveBuildContributionDate(directory)).toBe('20261127')
  })

  it('omits the date without a repository, commits, or a non-temp commit', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'orca-contribution-date-'))
    directories.push(directory)
    expect(resolveBuildContributionDate(directory)).toBeNull()
    const { directory: emptyRepository, git } = await repository()
    expect(resolveBuildContributionDate(emptyRepository)).toBeNull()
    await git(['commit', '--allow-empty', '-m', 'temp: notes'])
    expect(resolveBuildContributionDate(emptyRepository)).toBeNull()
  })

  it.each(['ENOENT', 'ETIMEDOUT', 'EACCES'])('omits the date when Git fails with %s', (code) => {
    execFileSync.mockImplementationOnce(() => {
      throw Object.assign(new Error(code), { code })
    })
    expect(resolveBuildContributionDate()).toBeNull()
  })

  it.each(['', 'not a date'])('omits unavailable or malformed output %j', (output) => {
    execFileSync.mockReturnValueOnce(output)
    expect(resolveBuildContributionDate()).toBeNull()
  })
})
