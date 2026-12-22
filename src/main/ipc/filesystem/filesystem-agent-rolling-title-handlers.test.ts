import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  RollingAgentTitleArgs,
  RollingAgentTitleResult
} from '../../../shared/rolling-agent-title'

type RollingTitleHandler = (
  event: unknown,
  args: RollingAgentTitleArgs
) => Promise<RollingAgentTitleResult>

const {
  handlers,
  resolveTextGenerationParams,
  generateConversationNameFromContext,
  resolveGenerationTarget,
  resolveModelDiscoveryLocalPath
} = vi.hoisted(() => ({
  handlers: new Map<string, RollingTitleHandler>(),
  resolveTextGenerationParams: vi.fn(),
  generateConversationNameFromContext: vi.fn(),
  resolveGenerationTarget: vi.fn(),
  resolveModelDiscoveryLocalPath: vi.fn()
}))
vi.mock('electron', () => ({
  ipcMain: {
    handle: (name: string, handler: RollingTitleHandler) => handlers.set(name, handler)
  }
}))
vi.mock('../../text-generation/commit-message-text-generation', () => ({
  resolveCommitMessageSettings: resolveTextGenerationParams,
  generateConversationNameFromContext
}))
vi.mock('../../agent-hooks/first-work/first-work-generation-target', () => ({
  resolveGenerationTarget
}))
vi.mock('./source-control/filesystem-source-control-ai-targets', () => ({
  resolveModelDiscoveryLocalPath
}))

import { registerFilesystemAgentRollingTitleHandlers } from './filesystem-agent-rolling-title-handlers'
import type { FilesystemHandlerContext } from './filesystem-handler-context'

const LOCAL_TARGET = { kind: 'local' as const, cwd: '/resolved/wt' }

function invoke(args: Partial<RollingAgentTitleArgs>): Promise<RollingAgentTitleResult> {
  return handlers.get('agentStatus:generateRollingTitle')!(null, {
    worktreePath: '/repo/wt',
    turns: [{ prompt: 'Make the sidebar label follow the conversation' }],
    ...args
  })
}

beforeEach(() => {
  handlers.clear()
  for (const mock of [
    resolveTextGenerationParams,
    generateConversationNameFromContext,
    resolveGenerationTarget,
    resolveModelDiscoveryLocalPath
  ]) {
    mock.mockReset()
  }
  resolveTextGenerationParams.mockReturnValue({
    ok: true,
    params: {
      agentId: 'opencode',
      agentArgs: '--model provider/flash',
      customPrompt: 'Prefer nouns',
      commandInputTemplate: '{basePrompt}'
    }
  })
  resolveModelDiscoveryLocalPath.mockResolvedValue('/resolved/wt')
  resolveGenerationTarget.mockResolvedValue(LOCAL_TARGET)
  generateConversationNameFromContext.mockResolvedValue({
    success: true,
    name: 'Wire resolver tier'
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handler only ever calls store.getSettings().
  const context = { store: { getSettings: () => ({}) } } as unknown as FilesystemHandlerContext
  registerFilesystemAgentRollingTitleHandlers(context)
})

describe('agentStatus:generateRollingTitle', () => {
  it('names the conversation with the Chat name action and its full recipe', async () => {
    const result = await invoke({
      openingRequest: 'Audit the quit flow',
      turns: [
        { prompt: 'Check macOS 26', assistantMessage: 'Found two issues.' },
        { prompt: 'Fix both' }
      ]
    })
    expect(result).toEqual({ success: true, title: 'Wire resolver tier' })
    expect(generateConversationNameFromContext).toHaveBeenCalledWith(
      {
        firstPrompt: 'Audit the quit flow',
        recentTurns: 'User: Check macOS 26\nAssistant: Found two issues.\n\nUser: Fix both'
      },
      {
        agentId: 'opencode',
        agentArgs: '--model provider/flash',
        customPrompt: 'Prefer nouns',
        commandInputTemplate: '{basePrompt}'
      },
      LOCAL_TARGET
    )
    expect(resolveTextGenerationParams.mock.calls[0].slice(2)).toEqual(['conversationName', null])
    expect(resolveGenerationTarget).toHaveBeenCalledWith('/resolved/wt', 'opencode', {
      getAgentEnvResolvers: expect.any(Function)
    })
  })

  it('keeps the previous title when the model answers with a sentence', async () => {
    generateConversationNameFromContext.mockResolvedValue({
      success: true,
      name: 'I cannot tell which repos you touched from this'
    })
    expect(await invoke({})).toEqual({ success: false, error: 'Generated text is not a title.' })
  })

  it("surfaces the resolver's own error and never spawns an agent", async () => {
    resolveTextGenerationParams.mockReturnValue({ ok: false, error: 'No chat-name agent set.' })
    expect(await invoke({})).toEqual({ success: false, error: 'No chat-name agent set.' })
    expect(generateConversationNameFromContext).not.toHaveBeenCalled()
  })

  it('refuses an SSH workspace without reading a local path or spawning an agent', async () => {
    const result = await invoke({ connectionId: 'ssh-1' })
    expect({
      result,
      localPathReads: resolveModelDiscoveryLocalPath.mock.calls.length,
      spawned: generateConversationNameFromContext.mock.calls.length
    }).toEqual({
      result: { success: false, error: 'Rolling titles are not available for SSH workspaces.' },
      localPathReads: 0,
      spawned: 0
    })
  })

  it('reports failures without inventing a title', async () => {
    generateConversationNameFromContext.mockResolvedValue({
      success: false,
      error: 'claude exited 1'
    })
    const generationFailed = await invoke({})
    resolveGenerationTarget.mockResolvedValue(null)
    const noTarget = await invoke({})
    const blankPrompt = await invoke({ turns: [{ prompt: '   ' }] })

    expect({ generationFailed, noTarget, blankPrompt }).toEqual({
      generationFailed: { success: false, error: 'claude exited 1' },
      noTarget: { success: false, error: 'Could not prepare the title generation environment.' },
      blankPrompt: { success: false, error: 'No prompt to summarize.' }
    })
  })
})
