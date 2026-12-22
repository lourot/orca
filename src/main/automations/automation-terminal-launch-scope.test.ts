import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ launch: vi.fn(), stamp: vi.fn() }))
vi.mock('./launch/automation-terminal-launch', () => ({
  launchAutomationTerminalAgent: mocks.launch,
  runOwnHandle: vi.fn()
}))
vi.mock('../agent-credentials/agent-credential-launch-env', () => ({
  agentCredentialLaunchEnv: () => ({ set: {}, managedKeys: [], stamp: mocks.stamp() })
}))

import { launchAutomationTerminalAgent } from './automation-terminal-launch-scope'

type LaunchArgs = Parameters<typeof launchAutomationTerminalAgent>

function args(workspaceMode: 'existing' | 'new_per_run'): LaunchArgs {
  const request = {
    automation: { workspaceMode, workspaceId: 'repo-1::/Users/alice/acme/orca' },
    run: { id: 'now' },
    target: { ok: true, repo: { id: 'repo-1', path: '/Users/alice/acme/orca' } },
    runs: [
      { id: 'same', credentialStamp: 'p:2:x' },
      { id: 'older-scope', credentialStamp: 'p:1:x' },
      { id: 'unstamped' }
    ]
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the wrapper reads only these fields; the inner launcher is mocked.
  return [{}, request] as unknown as LaunchArgs
}

const offeredRunIds = (): string[] =>
  mocks.launch.mock.lastCall?.[1].runs.map((run: { id: string }) => run.id)

describe('launchAutomationTerminalAgent (credential scope)', () => {
  it('offers only runs started with the current scope for reuse and stamps the new run', async () => {
    mocks.stamp.mockReturnValue('p:2:x')
    mocks.launch.mockResolvedValue({
      workspaceId: 'w',
      terminalHandle: 'h',
      terminalSessionId: null
    })
    const launched = await launchAutomationTerminalAgent(...args('existing'))
    expect(offeredRunIds()).toEqual(['same'])
    expect(launched.credentialStamp).toBe('p:2:x')
  })

  it('leaves per-run workspaces alone', async () => {
    mocks.launch.mockResolvedValue({
      workspaceId: 'w',
      terminalHandle: 'h',
      terminalSessionId: null
    })
    const launched = await launchAutomationTerminalAgent(...args('new_per_run'))
    expect(offeredRunIds()).toEqual(['same', 'older-scope', 'unstamped'])
    expect(launched.credentialStamp).toBeUndefined()
  })
})
