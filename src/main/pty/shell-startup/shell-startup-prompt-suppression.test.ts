import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { seedStartupPromptSuppressionEnv } from './shell-startup-prompt-suppression-env'
import { createPtyShellLaunchPlan } from '../../daemon/pty-subprocess/shell-launch-plan'
import { createLocalPtyLaunchPlan } from '../../providers/local-pty/local-pty-launch-plan'
import { finalizeLocalPtySpawnEnvironment } from '../../providers/local-pty/local-pty-finalize-environment'
import type * as LocalPtyExecutableSpawn from '../../providers/local-pty/local-pty-executable-spawn'

const fixture = vi.hoisted(() => ({ home: '' }))
vi.mock('electron', () => ({ app: { getPath: () => fixture.home } }))
vi.mock('../../providers/local-pty/local-pty-executable-spawn', async (original) => ({
  ...(await original<typeof LocalPtyExecutableSpawn>()),
  ensureNodePtySpawnHelperExecutable: () => undefined
}))

beforeEach(() => {
  fixture.home = mkdtempSync(join(tmpdir(), 'orca-startup-prompts-'))
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(fixture.home, { recursive: true, force: true })
})

describe('startup prompt suppression', () => {
  it.each([
    ['interactive', undefined, undefined, [], undefined],
    ['command', 'printf ready', undefined, [], 'true'],
    ['explicit override', 'printf ready', 'false', [], 'false'],
    ['explicit deletion', 'printf ready', undefined, ['DISABLE_AUTO_UPDATE'], undefined]
  ] as const)(
    'preserves %s behavior on both PTY launch paths',
    (_case, command, value, deleted, expected) => {
      if (process.platform === 'win32') {
        return
      }
      const seed = (): Record<string, string> => ({
        HOME: fixture.home,
        PATH: '/usr/bin:/bin',
        ...(value === undefined ? {} : { DISABLE_AUTO_UPDATE: value })
      })
      const daemonEnv = seed()
      createPtyShellLaunchPlan(
        {
          sessionId: 'startup-prompt-test',
          cwd: fixture.home,
          cols: 80,
          rows: 24,
          shellOverride: '/bin/bash',
          command,
          envToDelete: [...deleted]
        },
        daemonEnv
      )
      const spawn = {
        cwd: fixture.home,
        cols: 80,
        rows: 24,
        shellOverride: '/bin/bash',
        command,
        envToDelete: [...deleted]
      }
      const getOptions = () => ({
        getDefaultShell: () => '/bin/bash',
        isHistoryEnabled: () => false
      })
      const plan = createLocalPtyLaunchPlan(spawn, getOptions)
      if (!('shellPath' in plan)) {
        throw new Error('Expected immediate POSIX plan')
      }
      const localEnv = seed()
      finalizeLocalPtySpawnEnvironment({ spawn, getOptions, plan, env: localEnv })
      expect([daemonEnv.DISABLE_AUTO_UPDATE, localEnv.DISABLE_AUTO_UPDATE]).toEqual([
        expected,
        expected
      ])
    }
  )

  it('forwards the seeded keys through WSL without overriding inherited values', () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    const env = { WSLENV: 'CUSTOM/u', DISABLE_AUTO_UPDATE: 'false' }
    seedStartupPromptSuppressionEnv(env, {
      hasStartupCommand: true,
      shellPath: 'C:\\Windows\\System32\\wsl.exe'
    })
    expect(env.WSLENV.split(':')).toEqual([
      'CUSTOM/u',
      'POWERLEVEL9K_DISABLE_CONFIGURATION_WIZARD',
      'DISABLE_AUTO_UPDATE'
    ])
    expect(env.DISABLE_AUTO_UPDATE).toBe('false')
  })

  it.skipIf(process.platform === 'win32' || spawnSync('/bin/zsh', ['--version']).status !== 0)(
    'keeps the first command byte past a synthetic update prompt',
    () => {
      const env = { PATH: '/usr/bin:/bin' }
      seedStartupPromptSuppressionEnv(env, { hasStartupCommand: true, shellPath: '/bin/zsh' })
      const result = spawnSync(
        '/bin/zsh',
        [
          '-f',
          '-c',
          'if [[ -z "$DISABLE_AUTO_UPDATE" ]]; then read -k1 -u0 answer; fi; IFS= read -r command; print -r -- "$command"'
        ],
        { env, input: 'codex\n', encoding: 'utf8', timeout: 5000 }
      )
      expect(result.status).toBe(0)
      expect(result.stdout).toBe('codex\n')
    }
  )
})
