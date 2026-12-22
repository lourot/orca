import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentHookServer } from '../../../agent-hook-server'
import type { HookRootEvidence } from '../../../../../../shared/agent-hook-listener/presence/hook-process-root-evidence'
import { readAgentProcess } from '../../../../../../shared/agent-status/process/agent-process-presence-probe'
import { buildBody, PANE, postHookEvent } from '../../server.test-fixtures'

vi.mock('../../../../../telemetry/client', () => ({ track: vi.fn() }))
vi.mock('../../../../../telemetry/cohort-classifier', () => ({ getCohortAtEmit: () => ({}) }))

const SESSION = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const RELAUNCHED = { pid: 5151, platform: process.platform, startTime: 'birth-5151' }

// The owner must be a live process: a hook from another process first probes it.
async function liveOwner() {
  const observed = await readAgentProcess(process.pid)
  if (observed.verdict !== 'live') {
    throw new Error('cannot observe the test process')
  }
  return { pid: process.pid, platform: process.platform, startTime: observed.startTime }
}

describe.skipIf(process.platform === 'win32')('Claude Code relaunching itself in place', () => {
  let root: string
  let server: AgentHookServer

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'orca-claude-relaunch-'))
    server = new AgentHookServer()
    await server.start({ env: 'production', userDataPath: join(root, 'orca') })
  })

  afterEach(() => {
    server.stop()
    rmSync(root, { recursive: true, force: true })
  })

  async function stopFromSecondProcess(answer: HookRootEvidence['verdict']) {
    const owner = await liveOwner()
    server.setHookRootEvidenceReader(async (request) =>
      request.process.pid === owner.pid
        ? { verdict: 'root', binding: 'inc-1' }
        : { verdict: request.relaunchOf === owner.pid ? answer : 'unknown' }
    )
    const post = (payload: Record<string, unknown>, agentProcess: object) =>
      postHookEvent(
        server,
        buildBody(
          { ...payload, session_id: SESSION },
          { agentProcess: JSON.stringify(agentProcess) }
        )
      )
    expect((await post({ hook_event_name: 'UserPromptSubmit', prompt: 'go' }, owner)).status).toBe(
      204
    )
    expect(server.getStatusSnapshot()[0]).toMatchObject({ paneKey: PANE, state: 'working' })
    await post({ hook_event_name: 'Stop' }, RELAUNCHED)
    return server.getStatusSnapshot()[0]
  }

  it('lets a relaunch the host proves under the live owner settle the pane', async () => {
    expect(await stopFromSecondProcess('root')).toMatchObject({ state: 'done' })
  })

  it('keeps a nested claude -p from settling the live owner pane', async () => {
    expect(await stopFromSecondProcess('nested')).toMatchObject({ state: 'working' })
  })
})
