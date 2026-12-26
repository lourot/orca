import { expect, it } from 'vitest'
import type { AutomationRun } from '../../../shared/automations/history/automation-run'
import {
  captureRunAgentTurn,
  judgeHeldRunTurn,
  judgeIdleRun,
  judgeRunExit,
  type AutomationRunAgentEvidence
} from './automation-run-agent-evidence'

const SENT_AT = 1_000
const run: AutomationRun = {
  id: 'run-1',
  automationId: 'automation-1',
  title: 'Run',
  scheduledFor: SENT_AT,
  status: 'dispatched',
  trigger: 'manual',
  workspaceId: 'workspace-1',
  sessionKind: 'terminal',
  chatSessionId: null,
  terminalSessionId: null,
  terminalPaneKey: 'tab:1',
  terminalPtyId: 'pty-1',
  outputSnapshot: null,
  precheckResult: null,
  usage: null,
  error: null,
  startedAt: SENT_AT,
  dispatchedAt: SENT_AT,
  createdAt: SENT_AT
}

function evidenceWithDoneTurn(outcome: 'success' | 'failure'): AutomationRunAgentEvidence {
  const row = {
    state: 'done' as const,
    stateStartedAt: SENT_AT + 10,
    mainAgent: { state: 'done' as const, outcome, stateStartedAt: SENT_AT + 10 },
    lastAssistantMessage: 'Error: Model unavailable: openai/example'
  }
  return {
    getAgentStatusRowsForPane: () => [row],
    getAcceptedReply: () => undefined,
    subscribeStatusChanges: () => () => {},
    agentCommandsForRun: () => ['opencode']
  }
}

it('fails a run whose agent reported its turn failed, on every completion path', () => {
  const evidence = evidenceWithDoneTurn('failure')
  const failed = { kind: 'failed', errorCode: 'agentTurnFailed' }

  expect(judgeHeldRunTurn(evidence, run, SENT_AT, SENT_AT + 60_000, 1_000)).toMatchObject(failed)
  expect(judgeIdleRun(evidence, run, [], SENT_AT, SENT_AT + 60_000)).toMatchObject(failed)
  expect(
    judgeRunExit({ kind: 'exited', exitCode: 0 }, captureRunAgentTurn(evidence, run, SENT_AT))
  ).toMatchObject(failed)
})

it('still completes a run whose agent reported success', () => {
  const evidence = evidenceWithDoneTurn('success')

  expect(judgeHeldRunTurn(evidence, run, SENT_AT, SENT_AT + 60_000, 1_000)).toEqual({
    kind: 'completed'
  })
  expect(judgeIdleRun(evidence, run, [], SENT_AT, SENT_AT + 60_000)).toEqual({
    kind: 'completed'
  })
})
