import { describe, expect, it } from 'vitest'
import {
  automationDefaultArguments,
  automationDefaultLaunchChoices
} from './automation-launch-defaults'
import { automationTerminalLaunchInputs } from './automation-launch-setup'
import type { AutomationLaunchSetup } from './automation-launch-types'
import type { AgentLaunchChoices } from '../../agent-launch/choices/agent-launch-choices'
import type { TuiAgent } from '../../agent-launch/catalog/tui-agent'
import { resolveAgentStartupPlanInputs } from '../../agent-launch/startup/agent-startup-plan-inputs'
import { buildAgentStartupPlan } from '../../agent-launch/startup/tui-agent-startup'

const DEFAULTS: AgentLaunchChoices = {
  codex: { model: 'model-cheap', options: { effort: 'low' } }
}

function job(setup: AutomationLaunchSetup = {}, agentId: TuiAgent = 'codex') {
  return { agentId, ...setup }
}

function launchCommand(defaults?: AgentLaunchChoices): string | undefined {
  const inputs = automationTerminalLaunchInputs(job(), defaults)
  return buildAgentStartupPlan({
    ...resolveAgentStartupPlanInputs({
      agent: 'codex',
      settings: {
        agentDefaultArgs: {
          codex: '--model model-pinned -c model_reasoning_effort=medium --add-dir /tmp/x'
        }
      },
      platform: 'darwin',
      isRemote: false,
      shell: undefined,
      ...inputs
    }),
    prompt: '',
    allowEmptyPromptLaunch: true
  })?.launchCommand
}

describe('automationDefaultLaunchChoices', () => {
  it.each([
    ['a job without its own choices', job(), DEFAULTS.codex],
    ['a job that picked a model', job({ launchPreferences: { model: 'other' } }), undefined],
    [
      'a job that picked only an effort (model and effort are a pair)',
      job({ launchPreferences: { options: { effort: 'high' } } }),
      undefined
    ],
    [
      'a job whose extra arguments set the effort',
      job({ extraAgentArgs: '-c model_reasoning_effort=high' }),
      undefined
    ],
    ['a job whose own Arguments set the model', job({ agentArgs: '--model other' }), undefined],
    ['a job whose own Arguments set neither', job({ agentArgs: '--search' }), DEFAULTS.codex],
    ['an agent without a default', job({}, 'opencode'), undefined]
  ])('resolves %s', (_name, automation, expected) => {
    expect(automationDefaultLaunchChoices(automation, DEFAULTS)).toEqual(expected)
  })

  it('replaces the pinned model and effort in the host Arguments and keeps the rest', () => {
    const command = launchCommand(DEFAULTS)
    expect(command).toContain('model-cheap')
    expect(command).toContain('model_reasoning_effort=low')
    expect(command).toContain('--add-dir')
    expect(command).not.toContain('model-pinned')
    expect(command).not.toContain('model_reasoning_effort=medium')
    expect(launchCommand()).toContain('model-pinned')
  })

  it('previews the host Arguments without the flags the default overrides', () => {
    expect(
      automationDefaultArguments(
        'codex',
        "--model model-pinned -c model_reasoning_effort=medium --add-dir '/tmp/my dir'",
        { model: 'model-cheap', options: { effort: 'low' } }
      )
    ).toBe("--add-dir '/tmp/my dir'")
    expect(automationDefaultArguments('codex', '--search', { model: 'model-cheap' })).toBe(
      '--search'
    )
  })
})
