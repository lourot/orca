import { describe, expect, it, vi } from 'vitest'
import type * as LaunchEnv from './agent-credential-launch-env'

vi.mock('./agent-credential-launch-env', async (importOriginal) => ({
  ...(await importOriginal<typeof LaunchEnv>()),
  agentCredentialLaunchEnv: vi.fn((input: { local: boolean; privateLaunchAgent: string | null }) =>
    input.local
      ? {
          set: {
            GATEWAY_CLAUDE_KEY: 'test-claude-1',
            ...(input.privateLaunchAgent ? { GATEWAY_OPENCODE_KEY: 'test-opencode-1' } : {})
          },
          managedKeys: ['GATEWAY_CLAUDE_KEY', 'GATEWAY_OPENCODE_KEY'],
          stamp: 'p:1:x'
        }
      : { set: {}, managedKeys: ['GATEWAY_CLAUDE_KEY', 'GATEWAY_OPENCODE_KEY'], stamp: 'closed' }
  )
}))

import { applyAgentCredentialsToPtyLaunch } from './pty-agent-credentials'

const base = { worktreeId: 'repo-1::/Users/alice/acme/orca', shell: 'posix' as const }

describe('applyAgentCredentialsToPtyLaunch', () => {
  it('sets bound values over ambient ones and keeps them out of the provider deletions', () => {
    const envToDelete = ['GATEWAY_CLAUDE_KEY', 'OTHER']
    const env = applyAgentCredentialsToPtyLaunch({
      ...base,
      env: { GATEWAY_CLAUDE_KEY: 'ambient', GATEWAY_OPENCODE_KEY: 'ambient' },
      envToDelete,
      local: true,
      launchAgent: undefined,
      launchCommand: undefined
    })
    expect(env).toEqual({ GATEWAY_CLAUDE_KEY: 'test-claude-1' })
    expect(envToDelete).toEqual(['OTHER', 'GATEWAY_OPENCODE_KEY'])
  })

  it('deletes every managed name on a non-local launch', () => {
    const envToDelete: string[] = []
    const env = applyAgentCredentialsToPtyLaunch({
      ...base,
      env: undefined,
      envToDelete,
      local: false,
      launchAgent: 'claude',
      launchCommand: 'claude'
    })
    expect(env).toEqual({})
    expect(envToDelete).toEqual(['GATEWAY_CLAUDE_KEY', 'GATEWAY_OPENCODE_KEY'])
  })

  it('passes the shared-service agent only for a private OpenCode command', () => {
    const launch = (launchCommand: string) =>
      applyAgentCredentialsToPtyLaunch({
        ...base,
        env: {},
        envToDelete: [],
        local: true,
        launchAgent: 'opencode',
        launchCommand
      })
    expect(launch('opencode --standalone')?.GATEWAY_OPENCODE_KEY).toBe('test-opencode-1')
    expect(launch('opencode')?.GATEWAY_OPENCODE_KEY).toBeUndefined()
  })
})
