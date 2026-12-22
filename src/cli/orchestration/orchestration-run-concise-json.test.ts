import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const callMock = vi.fn()
const getTerminalHandleMock = vi.hoisted(() => vi.fn())

vi.mock('../output/command-result-output', () => ({ printResult: vi.fn() }))
vi.mock('../terminals/terminal-selector', () => ({ getTerminalHandle: getTerminalHandleMock }))

import { ORCHESTRATION_HANDLERS } from './orchestration-handlers'

const run = {
  id: 'run_example',
  objective: 'Coordinate workers',
  coordinator_handle: 'term_coordinator',
  consumer_generation: 1,
  legacy: 0,
  created_at: '2026-11-13T00:00:00Z'
}

async function printedJson(command: string, flags: [string, string][], result: unknown) {
  callMock.mockResolvedValueOnce({ result })
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  await ORCHESTRATION_HANDLERS[`orchestration ${command}`]({
    flags: new Map<string, string | boolean>([...flags, ['json', true]]),
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: these handlers only call the runtime.
    client: { call: callMock } as never,
    cwd: '/tmp/repo',
    json: true
  })
  return JSON.parse(String(log.mock.calls[0]?.[0]))
}

describe('concise Run JSON', () => {
  beforeEach(() => {
    callMock.mockReset()
    vi.stubEnv('ORCA_AGENT_SESSION_ID', undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  // A coordinator reads run.coordinator_handle to know whether it still owns the Run (#42103).
  it.each([
    ['run-show', [['id', 'run_example']]],
    ['run-current', [['from', 'term_coordinator']]],
    [
      'run-use',
      [
        ['id', 'run_example'],
        ['from', 'term_coordinator']
      ]
    ]
  ] satisfies [string, [string, string][]][])(
    '%s keeps the coordinator address reachable in default JSON',
    async (command, flags) => {
      const output = await printedJson(command, flags, { run })

      expect(output.result.run?.coordinator_handle).toBe('term_coordinator')
      expect(output.result.runId).toBe('run_example')
    }
  )

  it('keeps an unbound run-current explicit in default JSON', async () => {
    const output = await printedJson('run-current', [['from', 'term_coordinator']], { run: null })

    expect(output.result).toEqual({ runId: null, run: null })
  })
})
