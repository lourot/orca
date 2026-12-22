import { describe, expect, it, vi } from 'vitest'
import type * as LaunchEnv from './agent-credential-launch-env'
import type { AgentSessionExecutionLocation } from '../../shared/agent-session/lifecycle/agent-session-record'

const launchEnv = vi.hoisted(() => vi.fn())
vi.mock('./agent-credential-launch-env', async (importOriginal) => ({
  ...(await importOriginal<typeof LaunchEnv>()),
  agentCredentialLaunchEnv: launchEnv
}))

import { withAgentCredentials } from './structured-agent-credentials'

const MANAGED = ['GATEWAY_CLAUDE_KEY', 'GATEWAY_OPENCODE_KEY']
const location = (patch: Partial<AgentSessionExecutionLocation>) => ({
  location: {
    executionHostId: 'local' as const,
    wslDistro: null,
    workspaceId: 'repo-1::/Users/alice/acme/orca',
    workspaceKind: 'git-worktree' as const,
    ...patch
  }
})

describe('withAgentCredentials', () => {
  it.each([
    ['a local git worktree', {}, 'repo-1::/Users/alice/acme/orca', true],
    ['a WSL session', { wslDistro: 'Ubuntu' }, 'repo-1::/Users/alice/acme/orca', false],
    [
      'an SSH session',
      { executionHostId: 'ssh:box' as const },
      'repo-1::/Users/alice/acme/orca',
      false
    ],
    ['a folder workspace', { workspaceKind: 'folder' as const }, undefined, true]
  ])(
    'resolves %s with the right scope and never a private OpenCode server',
    (_l, patch, workspaceId, local) => {
      launchEnv.mockReturnValueOnce({ set: {}, managedKeys: MANAGED, stamp: 'closed' })
      withAgentCredentials(location(patch), {}, [])
      expect(launchEnv).toHaveBeenLastCalledWith({ workspaceId, local, privateLaunchAgent: null })
    }
  )

  it('sets bound values over the sealed env and lists only unset names for deletion', () => {
    launchEnv.mockReturnValueOnce({
      set: { GATEWAY_CLAUDE_KEY: 'test-claude-1' },
      managedKeys: MANAGED,
      stamp: 'p:1:x'
    })
    expect(
      withAgentCredentials(
        location({}),
        { GATEWAY_CLAUDE_KEY: 'login-shell', GATEWAY_OPENCODE_KEY: 'login-shell', KEEP: '1' },
        ['GATEWAY_CLAUDE_KEY', 'OTHER']
      )
    ).toEqual({
      env: { GATEWAY_CLAUDE_KEY: 'test-claude-1', KEEP: '1' },
      envToDelete: ['OTHER', 'GATEWAY_OPENCODE_KEY']
    })
  })
})
