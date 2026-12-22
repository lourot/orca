import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const AGENT_CREDENTIAL_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['agent-credentials', 'show'],
    summary: 'Show agent-credential variables, profiles and project bindings (never values)',
    usage: 'orca agent-credentials show [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: ['Stored values are never shown; only which variables have one.'],
    examples: ['orca agent-credentials show --json']
  },
  {
    path: ['agent-credentials', 'bind'],
    summary: "Ask the owner to change a project's agent-credential profile",
    usage:
      'orca agent-credentials bind --repo <selector> --credential-profile <id|name|none> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'repo', 'credential-profile'],
    notes: [
      'Blocks until the owner confirms or cancels in the Orca window (Touch ID where available), or about five minutes pass. Exits 0 when approved or unchanged, 1 otherwise; --json reports the status.',
      'Only the local orca CLI can ask, one request at a time; a second gets status busy. A hidden or minimized window answers unavailable at once.',
      '--credential-profile none removes the binding. Changes apply to agent sessions started afterwards.',
      'Editing variables, profiles and values, and approving restored bindings, stay in Settings → Agents.'
    ],
    examples: [
      'orca agent-credentials bind --repo path:/path/to/repo --credential-profile work',
      'orca agent-credentials bind --repo path:/path/to/repo --credential-profile none --json'
    ]
  }
]
