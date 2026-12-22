import { describe, expect, it } from 'vitest'
import { normalizeAgentCredentialVariables } from './agent-credentials-types'

describe('normalizeAgentCredentialVariables', () => {
  it('keeps one entry per allowed name, requires an agent and derives the shared-service flag', () => {
    expect(
      normalizeAgentCredentialVariables([
        { variable: 'GATEWAY_OPENCODE_KEY', agent: 'opencode', sharedService: false },
        { variable: 'GATEWAY_CLAUDE_KEY', agent: 'claude', sharedService: true },
        { variable: 'GATEWAY_CLAUDE_KEY', agent: 'codex' },
        { variable: 'GATEWAY_ANY_KEY', agent: null },
        { variable: 'lowercase', agent: 'claude' },
        { variable: 'PATH', agent: 'claude' },
        { variable: 'ORCA_TOKEN', agent: 'claude' },
        { variable: 'CODEX_HOME', agent: 'codex' },
        { variable: 'XDG_STATE_HOME', agent: 'opencode' },
        { variable: 'OPENCODE_CONFIG_DIR', agent: 'opencode' },
        'GATEWAY_STRING_KEY'
      ])
    ).toEqual([
      { variable: 'GATEWAY_OPENCODE_KEY', agent: 'opencode', sharedService: true },
      { variable: 'GATEWAY_CLAUDE_KEY', agent: 'claude', sharedService: false }
    ])
  })
})
