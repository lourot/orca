// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNoteSendAppState, LEAF_ID } from '@/lib/active-agent-note-send-test-harness'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import { makePaneKey, isTerminalLeafId } from '../../../../shared/workspace-layout/stable-pane-id'
import { captureTerminalDictationSend } from './dictation-terminal-send'
import { runTerminalPtyInputTransaction } from './terminal-pty-input-transaction'

type TestState = ReturnType<typeof createNoteSendAppState> & {
  paneForegroundAgentByPaneKey: Record<string, never>
}
let appState: TestState
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  record: vi.fn()
}))
vi.mock('@/store', () => ({ useAppStore: { getState: () => appState } }))
vi.mock('@/runtime/runtime-rpc-client', () => ({ callRuntimeRpc: mocks.rpc }))
vi.mock('./terminal-input-activity', () => ({ recordTerminalUserInputForLeaf: mocks.record }))

let ptyId = 'pty-1'
let connected = true
let armed = true
let submitted = false
let inputs: { text?: string; enter?: true; terminal: string; requireAgentStatus: string }[]
const container = document.createElement('div')
const terminal = {
  modes: { bracketedPasteMode: true },
  onData: () => ({ dispose: () => undefined })
}
if (!isTerminalLeafId(LEAF_ID)) {
  throw new Error('Invalid fixture leaf')
}
const pane = { id: 1, leafId: LEAF_ID, container, terminal }
const transport = {
  getPtyId: () => ptyId,
  isConnected: () => connected,
  getConnectionId: () => null,
  getLocalSessionMetadata: () => ({ cwd: '/repo' })
}
const manager = { getPanes: () => [pane] }
const transports = new Map([[1, transport]])
const control = {
  shouldSubmit: () => armed,
  onSubmitting: () => {
    submitted = true
  }
}

async function capture() {
  const target = await captureTerminalDictationSend({
    tabId: 'tab-1',
    paneId: 1,
    getManager: () => manager,
    getPaneTransports: () => transports
  })
  if (!target) {
    throw new Error('Expected captured agent terminal')
  }
  return target
}

beforeEach(() => {
  vi.useFakeTimers()
  appState = { ...createNoteSendAppState(), paneForegroundAgentByPaneKey: {} }
  appState.tabsByWorktree['wt-1'] = [{ id: 'tab-1', launchAgent: 'codex' }]
  ptyId = 'pty-1'
  connected = true
  armed = true
  submitted = false
  terminal.modes.bracketedPasteMode = true
  inputs = []
  mocks.rpc.mockReset()
  mocks.rpc.mockImplementation(
    async (
      _target: RuntimeClientTarget,
      method: string,
      params: (typeof inputs)[number],
      options: { beforeSend?: () => void }
    ) => {
      options.beforeSend?.()
      if (method === 'terminal.list') {
        return {
          terminals: [{ handle: 'term-1', ptyId: 'pty-1', tabId: 'tab-1', leafId: LEAF_ID }]
        }
      }
      if (method === 'terminal.agentStatus') {
        return { agentStatus: { isRunningAgent: true, status: 'idle' } }
      }
      if (method !== 'terminal.send') {
        throw new Error(`Unexpected RPC ${method}`)
      }
      inputs.push(params)
      return { send: { accepted: true, writeSettlement: { outcome: 'accepted' } } }
    }
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('dictation terminal delivery', () => {
  it.each([
    [
      'another main-window workspace',
      () => {
        appState.activeWorktreeId = 'other-workspace'
        appState.activeTabId = 'other-tab'
        appState.tabsByWorktree['other-workspace'] = [{ id: 'other-tab' }]
      }
    ],
    [
      'stale cached agent status',
      () => {
        appState.runtimePaneTitlesByTabId['tab-1'] = { 0: 'Custom terminal title' }
        appState.agentStatusByPaneKey[makePaneKey('tab-1', LEAF_ID)] = {
          state: 'done',
          agentType: 'codex',
          restoredUnconfirmed: true,
          updatedAt: Date.now() - 600_000,
          stateStartedAt: Date.now() - 600_000,
          prompt: '',
          paneKey: makePaneKey('tab-1', LEAF_ID),
          stateHistory: []
        }
      }
    ]
  ] as const)('captures the original agent with %s', async (_condition, prepare) => {
    prepare()
    const target = await captureTerminalDictationSend({
      tabId: 'tab-1',
      paneId: 1,
      getManager: () => manager,
      getPaneTransports: () => transports
    })
    expect(target).not.toBeNull()
    if (!target) {
      throw new Error('Expected captured original agent')
    }
    const delivery = target.deliver('Ready words', undefined, control)
    await vi.runAllTimersAsync()
    expect(await delivery).toBe('sent')
    expect(inputs.map((input) => (input.enter ? 'ENTER' : input.text))).toEqual([
      '\x1b[200~',
      'Ready words',
      '\x1b[201~',
      'ENTER'
    ])
  })
  it('sends the whole wrapped prompt once to the captured pane after switching away', async () => {
    const target = await capture()
    appState.activeWorktreeId = 'other-workspace'
    appState.activeTabId = 'other-tab'
    const result = target.deliver(
      'Raw words',
      '<dictated-text>\nComplete words\n</dictated-text>',
      control
    )
    await vi.runAllTimersAsync()
    expect(await result).toBe('sent')
    expect(inputs.map((input) => (input.enter ? 'ENTER' : input.text))).toEqual([
      '\x1b[200~',
      '<dictated-text>\rComplete words\r</dictated-text>',
      '\x1b[201~',
      'ENTER'
    ])
    expect(
      inputs.every(
        (input) => input.terminal === 'term-1' && input.requireAgentStatus === 'sendable'
      )
    ).toBe(true)
  })

  it('does not press Enter until the paste write has been acknowledged', async () => {
    const target = await capture()
    const gate = Promise.withResolvers<{ send: { accepted: boolean } }>()
    mocks.rpc.mockImplementationOnce(async (_target, _method, _params, options) => {
      options.beforeSend?.()
      return await gate.promise
    })
    const result = target.deliver('Complete words', undefined, control)
    await vi.advanceTimersByTimeAsync(500)
    expect(submitted).toBe(false)
    gate.resolve({ send: { accepted: true } })
    await vi.runAllTimersAsync()
    expect(await result).toBe('sent')
    expect(inputs.filter((input) => input.enter)).toHaveLength(1)
  })

  it('finishes insertion but omits Enter when Undo is pressed during the post-paste delay', async () => {
    const target = await capture()
    const result = target.deliver('Complete words', undefined, control)
    await vi.advanceTimersByTimeAsync(1)
    armed = false
    await vi.runAllTimersAsync()
    expect(await result).toBe('pasted')
    expect(inputs.map((input) => (input.enter ? 'ENTER' : input.text))).toEqual([
      '\x1b[200~',
      'Complete words',
      '\x1b[201~'
    ])
  })

  it('never sends to a replacement PTY in the same pane', async () => {
    const target = await capture()
    ptyId = 'replacement-shell'
    const result = target.deliver('Complete words', undefined, control)
    await vi.runAllTimersAsync()
    expect(await result).toBe('undelivered')
    expect(inputs).toEqual([])
  })

  it('holds the paste lock through Enter so another paste cannot be submitted with this prompt', async () => {
    const target = await capture()
    const result = target.deliver('Complete words', undefined, control)
    await vi.advanceTimersByTimeAsync(1)
    const otherPaste = runTerminalPtyInputTransaction('pty-1', async () => {
      inputs.push({ terminal: 'term-1', text: 'Other draft', requireAgentStatus: 'sendable' })
    })
    await vi.runAllTimersAsync()
    expect(await result).toBe('sent')
    await otherPaste
    expect(inputs.map((input) => (input.enter ? 'ENTER' : input.text))).toEqual([
      '\x1b[200~',
      'Complete words',
      '\x1b[201~',
      'ENTER',
      'Other draft'
    ])
  })

  it('rechecks Undo immediately before dispatching Enter after an asynchronous runtime check', async () => {
    const target = await capture()
    const dispatch = mocks.rpc.getMockImplementation()
    if (!dispatch) {
      throw new Error('RPC fixture missing')
    }
    mocks.rpc.mockImplementation(async (runtimeTarget, method, params, options) => {
      if (params.enter) {
        armed = false
      }
      return await dispatch(runtimeTarget, method, params, options)
    })
    const result = target.deliver('Complete words', undefined, control)
    await vi.runAllTimersAsync()
    expect(await result).toBe('pasted')
    expect(submitted).toBe(false)
    expect(inputs.map((input) => (input.enter ? 'ENTER' : input.text))).toEqual([
      '\x1b[200~',
      'Complete words',
      '\x1b[201~'
    ])
  })

  it('preserves Windows input-record multiline encoding before the single submit', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows' })
    terminal.modes.bracketedPasteMode = false
    appState.agentStatusByPaneKey[makePaneKey('tab-1', LEAF_ID)] = {
      state: 'done',
      updatedAt: Date.now(),
      agentType: 'codex',
      prompt: '',
      stateStartedAt: Date.now(),
      paneKey: makePaneKey('tab-1', LEAF_ID),
      stateHistory: []
    }
    const target = await capture()
    const result = target.deliver('First\nSecond', undefined, control)
    await vi.runAllTimersAsync()
    expect(await result).toBe('sent')
    expect(inputs.map((input) => (input.enter ? 'ENTER' : input.text))).toEqual([
      'First\x1b\rSecond',
      'ENTER'
    ])
  })

  it('does not submit after a refused paste', async () => {
    const target = await capture()
    mocks.rpc.mockResolvedValue({ send: { accepted: false, refusedReason: 'permission' } })
    const result = target.deliver('Complete words', undefined, control)
    await vi.runAllTimersAsync()
    expect(await result).toBe('undelivered')
    expect(submitted).toBe(false)
  })

  it('does not retry or repaste after an unknown write outcome', async () => {
    const target = await capture()
    mocks.rpc.mockImplementation(async (_target, _method, _params, options) => {
      options.beforeSend?.()
      throw new Error('Lost acknowledgment')
    })
    const result = target.deliver('Complete words', undefined, control)
    await vi.runAllTimersAsync()
    expect(await result).toBe('unconfirmed')
    expect(submitted).toBe(false)
  })

  it('offers no send target when the host reports a shell', async () => {
    mocks.rpc.mockResolvedValueOnce({
      terminals: [{ handle: 'term-1', ptyId: 'pty-1', tabId: 'tab-1', leafId: LEAF_ID }]
    })
    mocks.rpc.mockResolvedValueOnce({ agentStatus: { isRunningAgent: false, status: null } })
    expect(
      await captureTerminalDictationSend({
        tabId: 'tab-1',
        paneId: 1,
        getManager: () => manager,
        getPaneTransports: () => transports
      })
    ).toBeNull()
  })
})
