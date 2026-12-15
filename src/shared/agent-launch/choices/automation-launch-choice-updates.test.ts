import { describe, expect, it } from 'vitest'
import { automationLaunchChoiceUpdates } from './automation-launch-choice-updates'
import type { AgentLaunchChoices } from './agent-launch-choices'

const SAVED: AgentLaunchChoices = {
  codex: { model: 'model-a', options: { effort: 'medium' } },
  claude: { model: 'opus' }
}

describe('automationLaunchChoiceUpdates', () => {
  it('sets a model for an agent without one', () => {
    expect(
      automationLaunchChoiceUpdates({}, 'codex', { model: ' model-a ' })
        .automationAgentLaunchChoices
    ).toEqual({ codex: { model: 'model-a' } })
  })

  it('sets and clears the effort beside the saved model', () => {
    const set = automationLaunchChoiceUpdates(SAVED, 'claude', { options: { effort: 'low' } })
    expect(set.automationAgentLaunchChoices.claude).toEqual({
      model: 'opus',
      options: { effort: 'low' }
    })
    const cleared = automationLaunchChoiceUpdates(SAVED, 'codex', { options: { effort: null } })
    expect(cleared.automationAgentLaunchChoices.codex).toEqual({ model: 'model-a' })
  })

  it('keeps an effort the new model still offers and drops one it does not', () => {
    expect(
      automationLaunchChoiceUpdates(SAVED, 'codex', { model: 'model-b' })
        .automationAgentLaunchChoices.codex
    ).toEqual({ model: 'model-b', options: { effort: 'medium' } })
    expect(
      automationLaunchChoiceUpdates(
        { codex: { model: 'model-a', options: { effort: 'not-a-level' } } },
        'codex',
        { model: 'model-b' }
      ).automationAgentLaunchChoices.codex
    ).toEqual({ model: 'model-b' })
  })

  it('clears the whole pair when the model is cleared and leaves other agents alone', () => {
    expect(
      automationLaunchChoiceUpdates(SAVED, 'codex', { model: null }).automationAgentLaunchChoices
    ).toEqual({ claude: { model: 'opus' } })
  })

  it('refuses an effort without a model and any permission choice', () => {
    expect(() =>
      automationLaunchChoiceUpdates({}, 'codex', { options: { effort: 'low' } })
    ).toThrow('Choose an automation model first')
    expect(() => automationLaunchChoiceUpdates(SAVED, 'codex', { permissionMode: 'own' })).toThrow(
      'Automation defaults hold only a model and effort'
    )
  })
})
