import { describe, expect, it, vi } from 'vitest'
import { EVERY_AGENT_CHAT } from '../../shared/native-chat/every-agent-chat.test-fixture'
import type { RuntimeTerminalCreate } from '../../shared/terminal/runtime/runtime-terminal-create-contract'
import { launchAutomationTerminalAgent } from './launch/automation-terminal-launch'
import { createAutomationLaunchGate } from './launch/automation-launch-gate'

function fakeRuntime(updateManagedWorktreeMeta: () => Promise<unknown>) {
  const startupTerminal: RuntimeTerminalCreate = {
    handle: 'term_new',
    tabId: 'tab-new',
    paneKey: 'tab-new:leaf-1',
    ptyId: 'pty-new',
    worktreeId: 'repo-1::/wt/auto',
    title: 'auto-nightly'
  }
  return {
    requireStore: () => ({ getSettings: () => ({ nativeChatProviders: EVERY_AGENT_CHAT }) }),
    createManagedWorktree: vi.fn(
      async (
        args: Record<string, unknown> & {
          onStartupTerminalCreated?: (terminal: RuntimeTerminalCreate) => void
        }
      ) => {
        args.onStartupTerminalCreated?.(startupTerminal)
        return {
          worktree: { id: 'repo-1::/wt/auto', displayName: 'auto-nightly' },
          startupTerminal
        }
      }
    ),
    resolveManagedTerminalWorkspaceTarget: vi.fn(async () => ({
      managedWorktree: { displayName: 'repo' },
      scope: { folderWorkspace: null }
    })),
    launchAgentTerminal: vi.fn(async () => ({
      handle: 'term-1',
      tabId: 'tab-1',
      paneKey: 'tab-1:leaf-1',
      ptyId: 'pty-1',
      worktreeId: 'wt-1',
      title: 'Nightly'
    })),
    updateManagedWorktreeMeta: vi.fn(updateManagedWorktreeMeta),
    getPtyExecutionHostMetadata: vi.fn(() => ({ executionHostId: 'local' })),
    deliverStartupFollowup: vi.fn(async () => true)
  }
}

function launch(
  runtime: ReturnType<typeof fakeRuntime>,
  workspaceMode: 'existing' | 'new_per_run'
) {
  return launchAutomationTerminalAgent(
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the launch reads only these runtime members.
    runtime as never,
    {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only these automation fields are read.
      automation: {
        id: 'auto-1',
        agentId: 'claude',
        prompt: 'fix the flaky test',
        workspaceMode,
        workspaceId: workspaceMode === 'existing' ? 'wt-1' : null,
        reuseSession: false
      } as never,
      run: { id: 'run-1', title: 'Nightly', scheduledFor: 1, trigger: 'scheduled' },
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the repo is read.
      target: { ok: true, repo: { id: 'repo-1', path: '/repo', displayName: 'repo' } } as never,
      runs: [],
      gate: createAutomationLaunchGate(() => true)
    }
  )
}

describe('automation terminal launch workspace tagging', () => {
  it('creates a per-run workspace already carrying the automation tag', async () => {
    const runtime = fakeRuntime(async () => ({}))
    await launch(runtime, 'new_per_run')
    expect(runtime.createManagedWorktree.mock.calls[0]?.[0]).toMatchObject({
      tags: ['automation']
    })
    expect(runtime.updateManagedWorktreeMeta).not.toHaveBeenCalled()
  })

  it('merges the automation tag into an existing workspace instead of replacing its tags', async () => {
    const runtime = fakeRuntime(async () => ({}))
    await launch(runtime, 'existing')
    await vi.waitFor(() =>
      expect(runtime.updateManagedWorktreeMeta).toHaveBeenCalledWith(
        'id:wt-1',
        { tagChanges: { add: ['automation'] } },
        undefined
      )
    )
  })

  it('keeps an admitted launch when tagging the existing workspace fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const runtime = fakeRuntime(async () => {
      throw new Error('metadata store offline')
    })
    const launched = await launch(runtime, 'existing')
    expect(launched).toMatchObject({ workspaceId: 'wt-1', terminalPaneKey: 'tab-1:leaf-1' })
    await vi.waitFor(() => expect(warn).toHaveBeenCalled())
    warn.mockRestore()
  })
})
