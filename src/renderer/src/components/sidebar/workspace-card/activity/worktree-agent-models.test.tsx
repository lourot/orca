// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import WorktreeCardAgents from './WorktreeCardAgents'
import { clearWorktreeAgentExpansionStateForTests } from './worktree-card-agents-expansion-state'
import type { TerminalTab } from '../../../../../../shared/workspace-layout/terminal-tab-types'
import { TooltipProvider } from '@/components/ui/tooltip'
import { normalizeAgentStatusEvent } from '@/hooks/ipc-events/agent-status/normalize-agent-status-event'

vi.mock('@/components/dashboard/use-agent-row-conversation-name', () => ({
  useAgentRowConversationName: () => null
}))
vi.mock('./CacheTimer', () => ({
  default: () => null,
  usePromptCacheCountdownForPane: () => null
}))
vi.mock('@/hooks/use-now', () => ({ useNow: () => NOW }))

const NOW = 2000
const LEAF = '11111111-1111-4111-8111-111111111111'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const originalState = useAppStore.getState()
let root: Root
let container: HTMLDivElement

function tab(id: string): TerminalTab {
  return {
    id,
    ptyId: null,
    worktreeId: 'folder-1',
    title: 'Claude',
    customTitle: null,
    color: null,
    sortOrder: 0,
    createdAt: 1
  }
}

beforeEach(() => {
  useAppStore.setState({ ...originalState, showAgentModels: true }, true)
  clearWorktreeAgentExpansionStateForTests()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useAppStore.setState(originalState, true)
  clearWorktreeAgentExpansionStateForTests()
  vi.restoreAllMocks()
})

describe('agent effort on workspace cards', () => {
  it('updates the rendered effort from paired IPC and removes unavailable values', () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW)
    act(() =>
      useAppStore.setState({
        tabsByWorktree: { 'folder-1': [tab('live')] },
        agentActivityDisplayMode: 'full'
      })
    )
    act(() =>
      root.render(
        <TooltipProvider>
          <WorktreeCardAgents worktreeId="folder-1" />
        </TooltipProvider>
      )
    )
    for (const effort of ['high', 'medium', undefined, 'invalid effort']) {
      const payload = normalizeAgentStatusEvent({
        paneKey: `live:${LEAF}`,
        connectionId: 'paired-host',
        worktreeId: 'folder-1',
        tabId: 'live',
        receivedAt: NOW,
        stateStartedAt: NOW,
        state: 'working',
        prompt: 'Review',
        agentType: 'codex',
        model: 'gpt-current',
        effort
      })
      if (!payload) {
        throw new Error('IPC status was rejected')
      }
      act(() =>
        useAppStore.getState().setAgentStatus(`live:${LEAF}`, payload, undefined, undefined, {
          worktreeId: 'folder-1',
          tabId: 'live',
          connectionId: 'paired-host'
        })
      )
      expect(
        container.querySelector('[data-agent-effort]')?.getAttribute('data-agent-effort')
      ).toBe(effort === 'high' || effort === 'medium' ? effort : undefined)
    }
  })
})
