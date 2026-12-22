import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const MESSAGE_LOG_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['message-log', 'record'],
    summary: "Add a message delivered outside a terminal to Orca's Messages page",
    usage:
      'orca message-log record --terminal <handle> (--text <text>|--text-file <path|->) --transport <claude-inbox|opencode-api|terminal> [--outcome accepted|refused] [--reason <text>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'terminal',
      'text',
      'text-file',
      'transport',
      'outcome',
      'reason'
    ],
    notes: [
      '`orca terminal send` already logs itself. Use this for messages that reach an agent through its own channel (a Claude Code inbox, the OpenCode API), or for a typed message that was never sent.',
      'The terminal is the recipient pane; Orca records its workspace and agent as they are now. Nothing is sent to it.',
      '--outcome defaults to accepted. refused shows the entry as not delivered, with --reason.'
    ],
    examples: [
      'orca message-log record --terminal term_123 --text-file /tmp/msg.txt --transport claude-inbox',
      'orca message-log record --terminal term_123 --text-file /tmp/msg.txt --transport terminal --outcome refused --reason "gave up after 900 s: draft"'
    ]
  }
]
