import { describe, expect, it } from 'vitest'
import type { NotificationDispatchRequest } from '../../shared/notification-settings-types'
import { buildNotificationOptions } from './notification-options'

const AGENT_SNAPSHOT: Partial<NotificationDispatchRequest> = {
  agentType: 'claude',
  agentState: 'done',
  agentPrompt: 'Do not show this request text',
  agentToolName: 'Bash',
  agentToolInput: 'ls',
  agentLastAssistantMessage: 'Do not show this reply either.',
  terminalTitle: 'Do not show the terminal title'
}

const CASES: {
  name: string
  request: NotificationDispatchRequest
  expected: { title: string; body: string }
}[] = [
  {
    name: 'agent: project as title, workspace as body, agent text dropped',
    request: {
      source: 'agent-task-complete',
      repoLabel: 'acme/orca',
      worktreeLabel: 'notif-text',
      ...AGENT_SNAPSHOT
    },
    expected: { title: 'acme/orca', body: 'notif-text' }
  },
  {
    name: 'agent blocked: same copy as finished',
    request: {
      source: 'agent-task-complete',
      repoLabel: 'acme/orca',
      worktreeLabel: 'notif-text',
      ...AGENT_SNAPSHOT,
      agentState: 'blocked'
    },
    expected: { title: 'acme/orca', body: 'notif-text' }
  },
  {
    name: 'agent without snapshot',
    request: { source: 'agent-task-complete', repoLabel: 'acme/orca', worktreeLabel: 'main' },
    expected: { title: 'acme/orca', body: 'main' }
  },
  {
    name: 'terminal bell',
    request: { source: 'terminal-bell', repoLabel: 'acme/orca', worktreeLabel: 'feature-x' },
    expected: { title: 'acme/orca', body: 'feature-x' }
  },
  {
    name: 'folder workspace without a project',
    request: { source: 'agent-task-complete', worktreeLabel: 'notes', ...AGENT_SNAPSHOT },
    expected: { title: 'notes', body: '' }
  },
  {
    name: 'project without a workspace label',
    request: { source: 'agent-task-complete', repoLabel: 'acme/orca' },
    expected: { title: 'acme/orca', body: '' }
  },
  {
    name: 'no labels',
    request: { source: 'terminal-bell', worktreeLabel: '  ' },
    expected: { title: 'workspace', body: '' }
  },
  {
    name: 'multi-line labels collapse to one line',
    request: { source: 'agent-task-complete', repoLabel: 'acme\n/orca', worktreeLabel: 'a\n\nb' },
    expected: { title: 'acme /orca', body: 'a b' }
  },
  {
    name: 'long labels are truncated to 80 characters',
    request: { source: 'agent-task-complete', repoLabel: 'r'.repeat(200), worktreeLabel: 'w' },
    expected: { title: `${'r'.repeat(79)}…`, body: 'w' }
  },
  {
    name: 'test notification keeps its own copy',
    request: { source: 'test', repoLabel: 'acme/orca', worktreeLabel: 'main' },
    expected: { title: 'Orca notifications are on', body: 'This is a test notification from Orca.' }
  }
]

describe('buildNotificationOptions', () => {
  it.each(CASES)('$name', ({ request, expected }) => {
    expect(buildNotificationOptions(request)).toEqual(expected)
  })
})
