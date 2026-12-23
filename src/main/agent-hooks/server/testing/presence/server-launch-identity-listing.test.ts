import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentHookServer } from '../../agent-hook-server'
import { buildBody, PANE, postHookEvent } from '../server.test-fixtures'
import {
  isLaunchHeldSince,
  recordFreshLaunch,
  retireLaunch,
  type PtyLaunchFacts
} from '../../../../runtime/terminal/launch/launch-evidence'
import { selectLiveLaunchIdentities } from '../../../../runtime/workspaces/process-listing/runtime-launch-identities'

vi.mock('../../../../telemetry/client', () => ({ track: vi.fn() }))
vi.mock('../../../../telemetry/cohort-classifier', () => ({ getCohortAtEmit: () => ({}) }))
vi.mock('../../../../../shared/agent-status/process/agent-process-presence-probe', () => ({
  probeAgentProcessPresence: vi.fn(async () => 'exited')
}))

const SESSION = { key: 'session_id' as const, id: 'c0dec0de-0000-4000-8000-000000000001' }
const CODEX_LAUNCH = {
  agent: 'codex',
  token: 'launch-token',
  config: { agentArgs: '', agentEnv: {} }
} as const

describe('a resumed agent listed before its first report', () => {
  let server: AgentHookServer
  let userDataPath: string
  let pty: PtyLaunchFacts

  async function startServer(): Promise<void> {
    server = new AgentHookServer()
    // Hydration keeps only placed panes' rows, so the lifecycle must be known first.
    server.setTerminalPaneLifecycle({
      ownsProcess: () => true,
      isStopping: () => false,
      isReversibleStop: () => false,
      isPlaced: () => true
    })
    await server.start({ env: 'production', userDataPath })
  }

  /** The spawn order: the PTY registers its launch, then the resume seeds its identity. */
  function resume(): void {
    pty = { incarnationId: 'inc-1' }
    recordFreshLaunch(pty, CODEX_LAUNCH)
    server.recordLaunchResumeIdentity({
      paneKey: PANE,
      worktreeId: 'wt-1',
      agentType: 'codex',
      providerSession: SESSION,
      launchedAt: Date.now()
    })
  }

  function listed() {
    return selectLiveLaunchIdentities(server.getStatusSnapshot(), {
      seededAt: (paneKey) => server.launchIdentitySeededAt(paneKey),
      identityOf: (row) => server.paneAgentIdentity(row.paneKey),
      isLaunchHeldSince: (_paneKey, agent, notAfter) => isLaunchHeldSince(pty, agent, notAfter)
    }).map((row) => ({ paneKey: row.paneKey, agent: row.agentType, id: row.providerSession?.id }))
  }

  beforeEach(async () => {
    userDataPath = mkdtempSync(join(tmpdir(), 'orca-launch-identity-'))
    await startServer()
  })

  afterEach(() => {
    server.stop()
    rmSync(userDataPath, { recursive: true, force: true })
  })

  it('lists the live launch it seeded, without a status row', () => {
    resume()
    expect(listed()).toEqual([{ paneKey: PANE, agent: 'codex', id: SESSION.id }])
    expect(server.getStatusChangeSnapshot()).toEqual([])
  })

  it('hands the pane to its real status at the first turn', async () => {
    resume()
    const body = buildBody({
      hook_event_name: 'UserPromptSubmit',
      session_id: SESSION.id,
      turn_id: 'turn-1',
      prompt: 'first real prompt'
    })
    expect((await postHookEvent(server, body, '/hook/codex')).status).toBe(204)
    expect(listed()).toEqual([])
    expect(server.getStatusChangeSnapshot()).toEqual([
      expect.objectContaining({ paneKey: PANE, state: 'working' })
    ])
  })

  it('keeps listing the conversation when the pane resumes the identity it already holds', () => {
    resume()
    // The pane's terminal died with no recorded exit (as across a restart); the window resumes it.
    vi.useFakeTimers({ now: Date.now() + 5_000 })
    try {
      resume()
      expect(listed()).toEqual([{ paneKey: PANE, agent: 'codex', id: SESSION.id }])
    } finally {
      vi.useRealTimers()
    }
  })

  it('drops the identity once its launch ends or another launch replaces it', () => {
    resume()
    retireLaunch(pty)
    expect(listed()).toEqual([])

    resume()
    // A later Orca launch of the same agent in that pane is not the one the seed describes.
    vi.useFakeTimers({ now: Date.now() + 5_000 })
    try {
      recordFreshLaunch(pty, CODEX_LAUNCH)
      expect(listed()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('drops the identity once the pane confirms its agent exited', () => {
    resume()
    // The runtime's word that the pane's shell is alone again (paneShellAlone).
    server.reconcileEndedProcessForPaneKeys([PANE], {
      confirmedExit: 'proven',
      preserveResumeIdentity: true
    })
    expect(server.paneAgentIdentity(PANE)?.ended).toBe(true)
    expect(listed()).toEqual([])
  })
})
