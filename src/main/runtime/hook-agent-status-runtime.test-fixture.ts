import { vi } from 'vitest'
import type { agentHookRuntimeDeps } from '../agent-hooks/runtime/agent-hook-runtime-deps'
import { OrcaRuntimeService } from './orca-runtime'
import { ORCA_LAYOUT_OWNER_IS_MAIN } from '../../shared/workspace-layout/layout-owner-switch'
import type { AgentStatusIpcPayload } from '../../shared/agent-status/contracts/agent-status-ipc-payload'
import { makePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import { committingSpawn } from './terminal/layout/bind-first-pane.test-fixture'
import { partialRuntimeStore } from './construction/test-context/runtime-store-partial-fixture'

export const LEAF_ID = '11111111-1111-4111-8111-111111111111'
export const TAB_ID = 'ask-tab'
export const WORKTREE_ID = 'wt-1'
export const PANE_KEY = makePaneKey(TAB_ID, LEAF_ID)
export const PTY_ID = 'pty-ask'
export const ASK_PROMPT = JSON.stringify({
  questions: [
    {
      question: 'Tabs or spaces?',
      header: 'Style',
      multiSelect: false,
      options: [{ label: 'Tabs' }, { label: 'Spaces' }]
    }
  ]
})
export const PROVIDER_SESSION = {
  key: 'session_id' as const,
  id: 'ac1f6b90-2f77-4f0e-9c5e-1d2f6a4b8c31',
  transcriptPath: '/transcripts/ac1f6b90.jsonl'
}

export function hookRow(overrides: Partial<AgentStatusIpcPayload> = {}): AgentStatusIpcPayload {
  const now = Date.now()
  return {
    paneKey: PANE_KEY,
    state: 'waiting',
    prompt: 'Tabs or spaces?',
    agentType: 'claude',
    toolName: 'AskUserQuestion',
    interactivePrompt: ASK_PROMPT,
    connectionId: null,
    receivedAt: now,
    stateStartedAt: now,
    tabId: TAB_ID,
    worktreeId: WORKTREE_ID,
    providerSession: PROVIDER_SESSION,
    ...overrides
  }
}

export async function createRuntimeWithHookRows(
  rows: AgentStatusIpcPayload[],
  statusWiring?: { deps: ReturnType<typeof agentHookRuntimeDeps> },
  extraDeps: Partial<NonNullable<ConstructorParameters<typeof OrcaRuntimeService>[2]>> = {}
): Promise<OrcaRuntimeService> {
  const readRows = statusWiring
    ? (): AgentStatusIpcPayload[] => [...rows, ...statusWiring.deps.getAgentStatusSnapshot()]
    : (): AgentStatusIpcPayload[] => rows
  // Main-owned layout requires a store to resolve PTY pane bindings.
  const store = ORCA_LAYOUT_OWNER_IS_MAIN
    ? partialRuntimeStore({
        getRepos: () => [],
        getRepo: () => undefined,
        getAllWorktreeMeta: () => ({}),
        getWorktreeMeta: () => undefined,
        getProjects: () => [],
        getSettings: () => ({})
      })
    : null
  const runtime = new OrcaRuntimeService(store, undefined, {
    ...(statusWiring
      ? {
          onTerminalAgentStatus: statusWiring.deps.onTerminalAgentStatus,
          reconcileAgentStatusForEndedProcess:
            statusWiring.deps.reconcileAgentStatusForEndedProcess,
          getAgentProviderSessionSnapshot: statusWiring.deps.getAgentProviderSessionSnapshot,
          getAgentProviderSessionRowsForPane: statusWiring.deps.getAgentProviderSessionRowsForPane
        }
      : {}),
    getAgentStatusSnapshot: readRows,
    ...(statusWiring ? {} : { getAgentProviderSessionRowsForPane: readRows }),
    ...extraDeps
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: this fixture replaces the existing protected resolver only to avoid filesystem discovery.
  const internals = runtime as unknown as {
    resolveTerminalWorkspaceLaunchScope: (selector: string) => Promise<unknown>
  }
  vi.spyOn(internals, 'resolveTerminalWorkspaceLaunchScope').mockResolvedValue({
    id: WORKTREE_ID,
    path: '/repo/app',
    connectionId: null,
    repo: null,
    folderWorkspace: null
  })
  runtime.setPtyController({
    spawn: vi.fn(committingSpawn(runtime, async () => ({ id: PTY_ID }))),
    write: () => true,
    kill: () => true,
    getForegroundProcess: async () => null
  })
  await runtime.createTerminal(`id:${WORKTREE_ID}`, {
    tabId: TAB_ID,
    leafId: LEAF_ID,
    launchAgent: 'claude',
    title: 'Terminal'
  })
  return runtime
}
