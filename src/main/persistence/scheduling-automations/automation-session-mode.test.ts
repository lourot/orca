// Session mode is one stored choice spread over three flags that clients of different ages write.
import { describe, expect, it } from 'vitest'
import type { AutomationUpdateInput } from '../../../shared/automations/automation-definition'
import { resolveAutomationSessionMode } from './automation-session-mode'

const SKIP_ANY = { reuseSession: false, skipWhileSessionOpen: false, skipWhileAgentOpen: true }

describe('resolveAutomationSessionMode', () => {
  it.each<[string, 'existing' | 'new_per_run', AutomationUpdateInput, typeof SKIP_ANY]>([
    ['an edit naming no mode keeps skip-if-any', 'existing', { name: 'Renamed' }, SKIP_ANY],
    [
      'an older client saving Fresh clears the skip-if-any it cannot show',
      'existing',
      { reuseSession: false, skipWhileSessionOpen: false },
      { reuseSession: false, skipWhileSessionOpen: false, skipWhileAgentOpen: false }
    ],
    [
      'an older client choosing skip-if-own clears skip-if-any',
      'existing',
      { skipWhileSessionOpen: true },
      { reuseSession: false, skipWhileSessionOpen: true, skipWhileAgentOpen: false }
    ],
    [
      'a new workspace per run has no workspace to watch',
      'new_per_run',
      { skipWhileAgentOpen: true },
      { reuseSession: false, skipWhileSessionOpen: false, skipWhileAgentOpen: false }
    ]
  ])('%s', (_case, workspaceMode, requested, expected) => {
    expect(resolveAutomationSessionMode(workspaceMode, requested, SKIP_ANY)).toEqual(expected)
  })

  it('refuses two modes at once', () => {
    expect(() =>
      resolveAutomationSessionMode(
        'existing',
        { skipWhileSessionOpen: true, skipWhileAgentOpen: true },
        SKIP_ANY
      )
    ).toThrow('Choose only one')
  })
})
