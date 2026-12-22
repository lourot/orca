// The skip-if-own probe against a real runtime: a fake one hid that desktop tabs read as closed.
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { AutomationRun } from '../../shared/automations/history/automation-run'
import { getDefaultWorkspaceSession } from '../../shared/orca-profiles/constants'
import { isRunSessionLive } from './automation-run-guards'
import { OrcaRuntimeService } from '../runtime/orca-runtime'
import { partialRuntimeStore } from '../runtime/construction/test-context/runtime-store-partial-fixture'
import type { WorkspaceSessionState } from '../../shared/workspace-session/workspace-session-state-types'

const TEST_WORKTREE_PATH = '/tmp/worktree-a'
const TEST_WORKTREE_ID = `repo-1::${TEST_WORKTREE_PATH}`

/** A runtime store holding one workspace session in memory, as the persisted store would. */
function makeRuntimeStoreWithWorkspaceSession(initial: WorkspaceSessionState) {
  let session = initial
  return {
    runtimeStore: partialRuntimeStore({
      getWorkspaceSession: () => session,
      getWorkspaceSessionHostIds: () => ['local'],
      setWorkspaceSession: (next: WorkspaceSessionState) => {
        session = next
      }
    })
  }
}

const RUN_PTY = `${TEST_WORKTREE_ID}@@run`
const REMINTED_PTY = `${TEST_WORKTREE_ID}@@reminted`

/** A desktop window showing `panePtyId` in one tab, as the renderer publishes it. */
async function desktopWithPane(panePtyId: string, foreground: string | null) {
  const tabId = randomUUID()
  const leafId = randomUUID()
  const runtime = new OrcaRuntimeService(
    makeRuntimeStoreWithWorkspaceSession(getDefaultWorkspaceSession()).runtimeStore
  )
  runtime.setPtyController({
    write: () => true,
    kill: () => false,
    stopAndWait: async () => false,
    getForegroundProcess: async () => foreground,
    confirmShellForeground: async () => foreground === 'zsh',
    listProcesses: async () => [
      { id: panePtyId, cwd: TEST_WORKTREE_PATH, title: 'claude', worktreeId: TEST_WORKTREE_ID }
    ]
  })
  runtime.attachWindow(1)
  await runtime.listTerminals()
  runtime.syncWindowGraph(1, {
    tabs: [
      { tabId, worktreeId: TEST_WORKTREE_ID, title: 'Claude', activeLeafId: leafId, layout: null }
    ],
    leaves: [{ tabId, worktreeId: TEST_WORKTREE_ID, leafId, paneRuntimeId: 1, ptyId: panePtyId }]
  })
  return { runtime, tabId, paneKey: `${tabId}:${leafId}` }
}

function runIn(
  paneKey: string
): Pick<AutomationRun, 'terminalPaneKey' | 'terminalPtyId' | 'workspaceId'> {
  return { terminalPaneKey: paneKey, terminalPtyId: RUN_PTY, workspaceId: TEST_WORKTREE_ID }
}

/** Puts the pane to sleep: the PTY is gone, the tab and the agent's resume record stay. */
function sleepPane(
  runtime: InstanceType<typeof OrcaRuntimeService>,
  tabId: string,
  paneKey: string,
  tabOpen: boolean,
  origin: 'worktree-sleep' | 'live' = 'worktree-sleep'
): void {
  const session = getDefaultWorkspaceSession()
  runtime.setWorkspaceSessionForWorktree(TEST_WORKTREE_ID, {
    ...session,
    tabsByWorktree: tabOpen
      ? {
          [TEST_WORKTREE_ID]: [
            {
              id: tabId,
              ptyId: null,
              worktreeId: TEST_WORKTREE_ID,
              title: 'Claude',
              customTitle: null,
              color: null,
              sortOrder: 0,
              createdAt: 1
            }
          ]
        }
      : {},
    sleepingAgentSessionsByPaneKey: {
      [paneKey]: {
        paneKey,
        tabId,
        worktreeId: TEST_WORKTREE_ID,
        agent: 'claude',
        providerSession: { key: 'session_id', id: 'provider-session-1' },
        prompt: '',
        state: 'done',
        capturedAt: 1,
        updatedAt: 1,
        origin
      }
    }
  })
}

describe('isRunSessionLive', () => {
  it('reads a desktop tab running the agent as open', async () => {
    const { runtime, paneKey } = await desktopWithPane(RUN_PTY, 'claude')

    expect(await isRunSessionLive(runtime, runIn(paneKey))).toBe(true)
  })

  it('reads a pane re-minted by a cold restore as open while the agent runs', async () => {
    const { runtime, paneKey } = await desktopWithPane(REMINTED_PTY, 'claude')

    expect(await isRunSessionLive(runtime, runIn(paneKey))).toBe(true)
  })

  it('reads a pane whose agent exited back to the shell as closed', async () => {
    const { runtime, paneKey } = await desktopWithPane(RUN_PTY, 'zsh')

    expect(await isRunSessionLive(runtime, runIn(paneKey))).toBe(false)
  })

  it('reads a sleeping agent conversation as open, and as closed once its tab is closed', async () => {
    const { runtime, tabId, paneKey } = await desktopWithPane(RUN_PTY, 'claude')
    await runtime.onPtyExit(RUN_PTY, 0)

    sleepPane(runtime, tabId, paneKey, true)
    expect(await isRunSessionLive(runtime, runIn(paneKey))).toBe(true)

    sleepPane(runtime, tabId, paneKey, false)
    expect(await isRunSessionLive(runtime, runIn(paneKey))).toBe(false)
  })

  // A finished agent's restore checkpoint outlives its process; it must not read as asleep forever.
  it('ignores a live-origin restore checkpoint whose process is gone', async () => {
    const { runtime, tabId, paneKey } = await desktopWithPane(RUN_PTY, 'claude')
    await runtime.onPtyExit(RUN_PTY, 0)

    sleepPane(runtime, tabId, paneKey, true, 'live')
    expect(await isRunSessionLive(runtime, runIn(paneKey))).toBe(false)
    expect(await runtime.readWorkspaceAgentOpen(TEST_WORKTREE_ID, null)).toBe('none')
  })

  it('finds a hand-started agent anywhere in the workspace, but not a plain shell', async () => {
    const agent = await desktopWithPane(RUN_PTY, 'claude')
    expect(await agent.runtime.readWorkspaceAgentOpen(TEST_WORKTREE_ID, null)).toBe('open')

    const shell = await desktopWithPane(RUN_PTY, 'zsh')
    expect(await shell.runtime.readWorkspaceAgentOpen(TEST_WORKTREE_ID, null)).toBe('none')
  })
})
