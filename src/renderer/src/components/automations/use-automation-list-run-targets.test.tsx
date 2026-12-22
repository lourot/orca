// @vitest-environment happy-dom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AutomationAuthorityRef } from '../../../../shared/automations/ownership/automation-owner-ref'
import type { AutomationRun } from '../../../../shared/automations/history/automation-run'
import { AUTOMATIONS_CHANGED_EVENT } from '@/components/automations/events/automations-changed-window-event'
import { makeAutomationListRow, makeRun } from './automations-page-fixtures'
import * as dispatch from './hosts/automation-row-action-dispatch'
import { getAutomationRunViewState } from './runs/automation-run-view-state'
import { useAutomationListRunTargets } from './use-automation-list-run-targets'

vi.mock('./hosts/automation-row-action-dispatch', async (importOriginal) => ({
  ...(await importOriginal<typeof dispatch>()),
  dispatchAutomationRunHistoryPage: vi.fn()
}))

const history = vi.mocked(dispatch.dispatchAutomationRunHistoryPage)
const unavailable = new Set<string>()
type Input = Parameters<typeof useAutomationListRunTargets>[0]
const row = makeAutomationListRow()

/** Model session presence separately from run status, as real workspace state does. */
function target(run: AutomationRun) {
  const exists = !!run.workspaceId && !unavailable.has(run.id)
  return {
    worktree: null,
    catalogAuthority: null,
    ownerEnvironmentId: null,
    expectedPairingRevision: undefined,
    terminalTarget:
      exists && run.terminalPaneKey
        ? {
            tabId: run.terminalSessionId ?? 'tab',
            paneKey: run.terminalPaneKey,
            leafId: 'leaf',
            ptyId: run.terminalPtyId
          }
        : null,
    viewState: getAutomationRunViewState({
      run,
      workspaceExists: exists,
      terminalTargetExists: exists && !!run.terminalPaneKey
    })
  }
}

/** Create a retained terminal session rather than relying on a completed status. */
function session(id: string, createdAt: number): AutomationRun {
  return makeRun({ id, createdAt, workspaceId: 'workspace', terminalPaneKey: 'tab:leaf' })
}

/** Use fresh callbacks on each render to catch accidental object-identity fetch loops. */
function input(overrides: Partial<Input> = {}): Input {
  return {
    enabled: true,
    rows: [row],
    context: { capturedOwners: new Map(), authority: { kind: 'desktop' } },
    legacyTarget: () => ({ kind: 'local' }),
    authorityForRow: () => ({ kind: 'desktop' }),
    runTargetFor: target,
    reloadToken: 0,
    ...overrides
  }
}

beforeEach(() => {
  history.mockReset()
  unavailable.clear()
  history.mockResolvedValue({ ok: true, value: { runs: [], nextCursor: null } })
})
afterEach(cleanup)

describe('useAutomationListRunTargets', () => {
  it('chooses the newest accessible session, skipping newer attempts and workspace fallbacks', async () => {
    history.mockResolvedValue({
      ok: true,
      value: {
        runs: [
          session('old', 1),
          makeRun({ id: 'skip', createdAt: 5, status: 'skipped_cooldown' }),
          makeRun({ id: 'workspace-only', createdAt: 4, workspaceId: 'workspace' }),
          session('new', 3)
        ],
        nextCursor: null
      }
    })
    const { result } = renderHook(() => useAutomationListRunTargets(input()))
    await waitFor(() => expect(result.current.targets.get(row.key)?.run.id).toBe('new'))
  })

  it('offers native chat and removes it as its workspace disappears without another history read', async () => {
    const chat = makeRun({
      id: 'chat',
      workspaceId: 'workspace',
      sessionKind: 'chat',
      chatSessionId: 'codex:session'
    })
    history.mockResolvedValue({ ok: true, value: { runs: [chat], nextCursor: null } })
    const { result, rerender } = renderHook(() => useAutomationListRunTargets(input()))
    await waitFor(() => expect(result.current.targets.get(row.key)?.run).toEqual(chat))
    unavailable.add('chat')
    rerender()
    expect(result.current.targets.size).toBe(0)
    expect(history).toHaveBeenCalledTimes(1)
  })

  it('continues pagination when no session exists and again when the candidate disappears', async () => {
    history.mockImplementation(async (_context, _row, options) => ({
      ok: true,
      value:
        options.cursor === 'older'
          ? { runs: [session('old', 1)], nextCursor: null }
          : options.cursor === 'next'
            ? { runs: [session('new', 2)], nextCursor: 'older' }
            : { runs: [makeRun({ id: 'skip', createdAt: 3 })], nextCursor: 'next' }
    }))
    const { result, rerender } = renderHook(() => useAutomationListRunTargets(input()))
    await waitFor(() => expect(result.current.targets.get(row.key)?.run.id).toBe('new'))
    expect(history).toHaveBeenCalledTimes(2)
    unavailable.add('new')
    rerender()
    await waitFor(() => expect(result.current.targets.get(row.key)?.run.id).toBe('old'))
    expect(history.mock.calls.map((call) => call[2].cursor)).toEqual([undefined, 'next', 'older'])
  })

  it('keeps colliding automation and run IDs isolated by row and acquired authority', async () => {
    const twin = { ...row, key: 'runtime-twin' }
    const runtime: AutomationAuthorityRef = {
      kind: 'runtime',
      environmentId: 'server',
      pairingRevision: 2
    }
    history.mockImplementation(async (_context, request) => ({
      ok: true,
      value: {
        runs: [session('same-id', request.rowKey === row.key ? 1 : 2)],
        nextCursor: null
      }
    }))
    const resolveTarget = vi.fn(target)
    const { result, rerender } = renderHook(() =>
      useAutomationListRunTargets(
        input({
          rows: [row, twin],
          authorityForRow: (entry) => (entry.key === twin.key ? runtime : { kind: 'desktop' }),
          runTargetFor: resolveTarget
        })
      )
    )
    await waitFor(() => expect(result.current.targets.size).toBe(2))
    expect(result.current.targets.get(twin.key)?.acquisition).toMatchObject({
      rowKey: twin.key,
      authority: runtime
    })
    expect(result.current.targets.get(row.key)?.run.createdAt).toBe(1)
    rerender()
    expect(history).toHaveBeenCalledTimes(2)
  })

  it('does not refetch for sorting or fresh callback identities', async () => {
    const twin = { ...row, key: 'second' }
    const { rerender } = renderHook(
      ({ reverse }) =>
        useAutomationListRunTargets(input({ rows: reverse ? [twin, row] : [row, twin] })),
      { initialProps: { reverse: false } }
    )
    await waitFor(() => expect(history).toHaveBeenCalledTimes(2))
    rerender({ reverse: true })
    expect(history).toHaveBeenCalledTimes(2)
  })

  it('discards late responses after filtering or re-pairing', async () => {
    const deferred =
      Promise.withResolvers<Awaited<ReturnType<typeof dispatch.dispatchAutomationRunHistoryPage>>>()
    history.mockReturnValueOnce(deferred.promise)
    const { result, rerender } = renderHook(
      ({ revision, visible }) =>
        useAutomationListRunTargets(
          input({
            rows: visible ? [row] : [],
            authorityForRow: () => ({
              kind: 'runtime',
              environmentId: 'server',
              pairingRevision: revision
            })
          })
        ),
      { initialProps: { revision: 1, visible: true } }
    )
    rerender({ revision: 2, visible: true })
    await waitFor(() => expect(history).toHaveBeenCalledTimes(2))
    await act(async () =>
      deferred.resolve({ ok: true, value: { runs: [session('stale', 1)], nextCursor: null } })
    )
    expect(result.current.targets.size).toBe(0)
    rerender({ revision: 2, visible: false })
    expect(result.current.targets.size).toBe(0)
  })

  it('bounds concurrent requests across refreshes and cancels queued work when disabled', async () => {
    const requests: ReturnType<
      typeof Promise.withResolvers<
        Awaited<ReturnType<typeof dispatch.dispatchAutomationRunHistoryPage>>
      >
    >[] = []
    history.mockImplementation(() => {
      const request =
        Promise.withResolvers<
          Awaited<ReturnType<typeof dispatch.dispatchAutomationRunHistoryPage>>
        >()
      requests.push(request)
      return request.promise
    })
    const rows = Array.from({ length: 7 }, (_, index) => ({ ...row, key: `row-${index}` }))
    const { result, rerender } = renderHook(
      ({ enabled }) => useAutomationListRunTargets(input({ rows, enabled })),
      { initialProps: { enabled: true } }
    )
    expect(history).toHaveBeenCalledTimes(4)
    act(() => result.current.refresh())
    expect(history).toHaveBeenCalledTimes(4)
    await act(async () => requests[0]?.resolve({ ok: true, value: { runs: [], nextCursor: null } }))
    expect(history).toHaveBeenCalledTimes(5)
    rerender({ enabled: false })
    await act(async () =>
      requests.forEach((request) =>
        request.resolve({ ok: true, value: { runs: [], nextCursor: null } })
      )
    )
    expect(history).toHaveBeenCalledTimes(5)
    expect(result.current.targets.size).toBe(0)
  })

  it('exposes failed reads and retries them rather than treating them as empty history', async () => {
    history.mockResolvedValueOnce({
      ok: false,
      notice: { message: 'offline', recovery: 'retry', severity: 'failure' }
    })
    const { result } = renderHook(() => useAutomationListRunTargets(input()))
    await waitFor(() => expect(result.current.failures).toHaveLength(1))
    act(() => result.current.refresh())
    await waitFor(() => expect(history).toHaveBeenCalledTimes(2))
    expect(result.current.failures).toEqual([])
  })

  it('refreshes on matching lifecycle events and when re-entering the list', async () => {
    const { rerender } = renderHook(
      ({ enabled }) => useAutomationListRunTargets(input({ enabled })),
      { initialProps: { enabled: true } }
    )
    await waitFor(() => expect(history).toHaveBeenCalledTimes(1))
    act(() =>
      window.dispatchEvent(
        new CustomEvent(AUTOMATIONS_CHANGED_EVENT, { detail: { environmentId: 'other-server' } })
      )
    )
    expect(history).toHaveBeenCalledTimes(1)
    act(() => window.dispatchEvent(new CustomEvent(AUTOMATIONS_CHANGED_EVENT)))
    await waitFor(() => expect(history).toHaveBeenCalledTimes(2))
    rerender({ enabled: false })
    rerender({ enabled: true })
    await waitFor(() => expect(history).toHaveBeenCalledTimes(3))
  })
})
