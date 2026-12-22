// @vitest-environment happy-dom

import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  paste: vi.fn(async (_args: { text: string }) => ({ status: 'pasted' as const }))
}))

vi.mock('./terminal-pane-paste-dispatch', () => ({ pasteTextIntoTerminalPane: mocks.paste }))
vi.mock('./terminal-paste-target-state', () => ({ isTerminalPanePasteTargetCurrent: () => true }))
vi.mock('../terminal-input-activity', () => ({ recordTerminalUserInputForLeaf: vi.fn() }))

import { insertText } from '@/components/dictation/dictation-insertion-target'
import { useTerminalDictationInsertEvent } from './use-terminal-dictation-insert-event'

function mountTab(tabId: string, active: boolean) {
  const terminal = { focus: vi.fn(), modes: { bracketedPasteMode: false } }
  const pane = { id: 1, leafId: 'leaf-1', terminal }
  const manager = { getPanes: () => [pane], getActivePane: () => pane }
  const transport = { getPtyId: () => 'pty-1', isConnected: () => true }
  renderHook(() =>
    useTerminalDictationInsertEvent({
      tabId,
      isActiveRef: { current: active },
      managerRef: { current: manager as never },
      paneTransportsRef: { current: new Map([[1, transport]]) as never }
    })
  )
  const target = { kind: 'terminal' as const, tabId, paneId: 1, pane: {} as HTMLElement }
  return { terminal, target }
}

describe('terminal dictation insertion', () => {
  it('delivers targeted dictation to its own tab even after the user switched away, without focusing it', async () => {
    mocks.paste.mockClear()
    const { terminal, target } = mountTab('tab-hidden', false)

    await expect(insertText('git status', target)).resolves.toBe(true)

    expect(mocks.paste.mock.calls.map(([args]) => args.text)).toEqual(['git status'])
    expect(terminal.focus).not.toHaveBeenCalled()
  })

  it('sends the agent-wrapped dictation only to a bracketed-paste pane, and one line elsewhere', async () => {
    mocks.paste.mockClear()
    const { terminal, target } = mountTab('tab-agent', true)

    await insertText('rm old\nlist files', target, '', '<wrapped/>')
    terminal.modes.bracketedPasteMode = true
    await insertText('rm old\nlist files', target, '', '<wrapped/>')

    expect(mocks.paste.mock.calls.map(([args]) => args.text)).toEqual([
      'rm old list files',
      '<wrapped/>'
    ])
  })
})
