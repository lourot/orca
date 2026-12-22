import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const SETTINGS_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['settings', 'list'],
    summary: "List the settings of the Orca host this CLI reaches, with each key's CLI tier",
    usage: 'orca settings list [--tier secret|read|write|owner] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'tier'],
    notes: [
      'Tiers: write keys can be set at once, owner keys need the owner to approve in the Orca window, read keys change only in Orca Settings, secret keys show only whether they are configured.',
      'Orca-internal keys (migration markers, ledgers) are not listed.',
      'With --environment, lists that host’s own settings.'
    ],
    examples: ['orca settings list --json', 'orca settings list --tier write']
  },
  {
    path: ['settings', 'get'],
    summary: 'Print one setting of the Orca host this CLI reaches',
    usage: 'orca settings get <key>[.<entry>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'setting'],
    positionalArgs: ['setting'],
    notes: [
      '<key>.<entry> prints one entry of a record-typed setting, such as agentDefaultArgs.claude.',
      'Secret settings print { "configured": true|false }, never their value.'
    ],
    examples: [
      'orca settings get terminalFontSize',
      'orca settings get agentDefaultArgs.claude --json'
    ]
  },
  {
    path: ['settings', 'set'],
    summary: 'Change one setting of the Orca host this CLI reaches',
    usage: 'orca settings set <key>[.<entry>] <value> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'setting', 'setting-value'],
    positionalArgs: ['setting', 'setting-value'],
    notes: [
      'Write-tier keys change at once. Owner-tier keys (agent commands, arguments, environment, permissions, shells, proxy bypass, what deleting a workspace deletes) wait until the owner confirms in the Orca window, with Touch ID where available, or about five minutes pass. Read and secret keys stay in Orca Settings.',
      'Exits 0 when applied or unchanged, 1 when the owner denies, nobody can approve (window hidden or minimized, headless server), the request times out, or another request is waiting; --json reports the status.',
      'Only the local orca CLI can request an owner-tier change, one at a time per host; paired devices change those in Settings.',
      'The value is parsed as JSON first (15, true, "text", {"a":1}); anything that is not JSON is sent as text. Pass a value that starts with -- as a quoted JSON string (\'"--flag"\'), or the CLI reads it as a flag.',
      'The change is validated, saved and applied to open windows at once; a few keys say they take effect at the next start.',
      '<key>.<entry> changes one entry of a record-typed key and keeps the others.'
    ],
    examples: [
      'orca settings set terminalFontSize 15',
      'orca settings set theme dark --json',
      'orca settings set worktreeTagColors.review \'"#f59e0b"\'',
      'orca settings set agentDefaultArgs.claude \'"--permission-mode plan"\''
    ]
  },
  {
    path: ['settings', 'unset'],
    summary: 'Put one setting of the Orca host this CLI reaches back to its default',
    usage: 'orca settings unset <key>[.<entry>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'setting'],
    positionalArgs: ['setting'],
    notes: [
      'Writes the default value; <key>.<entry> removes that entry from a record-typed key.',
      'Same tiers as `orca settings set`.'
    ],
    examples: [
      'orca settings unset terminalFontSize',
      'orca settings unset worktreeTagColors.review'
    ]
  }
]
