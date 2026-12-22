import { describe, expect, it, vi } from 'vitest'
import { createAutomationRunWriter } from './run-history/run-writer'
import type { AutomationRun } from '../../shared/automations/history/automation-run'
import type { AutomationOwnerPrecondition } from '../../shared/automations/ownership/automation-owner-precondition'

const SELF: AutomationOwnerPrecondition = { selector: { kind: 'self' } }
const SSH: AutomationOwnerPrecondition = {
  selector: { kind: 'ssh', targetId: 'box', targetGeneration: 1 }
}

function harness() {
  let row = {
    id: 'run-1',
    automationId: 'auto-1',
    status: 'pending',
    workspaceId: 'wt-1'
  } as AutomationRun
  let owner: AutomationOwnerPrecondition | null = SELF
  const publish = vi.fn()
  const store = {
    flushPendingOrThrowAsync: vi.fn().mockResolvedValue(undefined),
    createAutomationRun: vi.fn(() => row),
    updateAutomationRun: vi.fn((result: { status: AutomationRun['status'] }) => {
      row = { ...row, status: result.status }
      return row
    }),
    recordRepeatedAutomationSkip: vi.fn(() => null),
    advanceAutomationNextRun: vi.fn(),
    automationChangeSelector: vi.fn(() => ({ kind: 'self' as const })),
    listAutomationRuns: vi.fn(() => [row]),
    automationOwnerPrecondition: vi.fn(() => owner)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the writer reads only these store members.
  const writer = createAutomationRunWriter(store as never, publish)
  const starts = () => publish.mock.calls.filter(([payload]) => payload.startedRun)
  return {
    store,
    writer,
    publish,
    starts,
    setOwner: (next: AutomationOwnerPrecondition | null) => {
      owner = next
    }
  }
}

describe('automation run writer started-run decoration', () => {
  it('publishes the start only after the held flush is acknowledged', async () => {
    const h = harness()
    const ack = Promise.withResolvers<void>()
    h.store.flushPendingOrThrowAsync.mockReturnValueOnce(ack.promise)
    const pending = h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })
    await Promise.resolve()
    expect(h.publish).not.toHaveBeenCalled()
    ack.resolve()
    await pending
    expect(h.starts()).toEqual([
      [
        expect.objectContaining({
          startedRun: { runId: 'run-1', workspaceId: 'wt-1', owner: SELF }
        })
      ]
    ])
  })

  it('emits nothing on a failed flush and exactly one start on the recovered retry', async () => {
    const h = harness()
    h.store.flushPendingOrThrowAsync.mockRejectedValueOnce(new Error('disk full'))
    await expect(h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })).rejects.toThrow(
      'disk full'
    )
    expect(h.publish).not.toHaveBeenCalled()
    await h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })
    await h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })
    expect(h.starts()).toHaveLength(1)
  })

  it.each(['dispatching', 'dispatched'] as const)(
    'preserves a concurrent start when the %s flush is acknowledged first',
    async (firstStatus) => {
      const h = harness()
      const linkingAck = Promise.withResolvers<void>()
      const dispatchedAck = Promise.withResolvers<void>()
      h.store.flushPendingOrThrowAsync
        .mockReturnValueOnce(linkingAck.promise)
        .mockReturnValueOnce(dispatchedAck.promise)
      const linking = h.writer.updateRun({ runId: 'run-1', status: 'dispatching' })
      const dispatched = h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })
      const first =
        firstStatus === 'dispatching'
          ? { ack: linkingAck, write: linking }
          : { ack: dispatchedAck, write: dispatched }
      const second =
        firstStatus === 'dispatching'
          ? { ack: dispatchedAck, write: dispatched }
          : { ack: linkingAck, write: linking }

      expect(h.publish).not.toHaveBeenCalled()
      first.ack.resolve()
      await first.write
      expect(h.starts()).toHaveLength(firstStatus === 'dispatched' ? 1 : 0)
      second.ack.resolve()
      await second.write
      await h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })

      expect(h.starts()).toEqual([
        [
          {
            reason: 'run',
            selector: { kind: 'self' },
            startedRun: {
              runId: 'run-1',
              workspaceId: 'wt-1',
              owner: { selector: { kind: 'self' } }
            }
          }
        ]
      ])
    }
  )

  it('retains a concurrent start for retry when its dispatched flush fails', async () => {
    const h = harness()
    const linkingAck = Promise.withResolvers<void>()
    const dispatchedAck = Promise.withResolvers<void>()
    h.store.flushPendingOrThrowAsync
      .mockReturnValueOnce(linkingAck.promise)
      .mockReturnValueOnce(dispatchedAck.promise)
    const linking = h.writer.updateRun({ runId: 'run-1', status: 'dispatching' })
    const dispatched = h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })
    const failed = expect(dispatched).rejects.toThrow('disk full')

    linkingAck.resolve()
    await linking
    expect(h.starts()).toEqual([])
    dispatchedAck.reject(new Error('disk full'))
    await failed
    expect(h.starts()).toEqual([])
    await h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })

    expect(h.starts()).toHaveLength(1)
  })

  it('suppresses a concurrent start when a final status precedes its acknowledgement', async () => {
    const h = harness()
    const dispatchedAck = Promise.withResolvers<void>()
    const completedAck = Promise.withResolvers<void>()
    h.store.flushPendingOrThrowAsync
      .mockReturnValueOnce(dispatchedAck.promise)
      .mockReturnValueOnce(completedAck.promise)
    const dispatched = h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })
    const completed = h.writer.updateRun({ runId: 'run-1', status: 'completed' })

    expect(h.publish).not.toHaveBeenCalled()
    dispatchedAck.resolve()
    await dispatched
    completedAck.resolve()
    await completed

    expect(h.starts()).toEqual([])
    expect(h.store.listAutomationRuns()[0].status).toBe('completed')
  })

  it('drops a staged start once the run reaches a final status', async () => {
    const h = harness()
    h.store.flushPendingOrThrowAsync.mockRejectedValueOnce(new Error('disk full'))
    await expect(h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })).rejects.toThrow()
    await h.writer.updateRun({ runId: 'run-1', status: 'completed' })
    expect(h.publish).toHaveBeenCalledOnce()
    expect(h.starts()).toEqual([])
  })

  it('keeps only the normal refresh when the owner changed before the flush landed', async () => {
    const h = harness()
    const ack = Promise.withResolvers<void>()
    h.store.flushPendingOrThrowAsync.mockReturnValueOnce(ack.promise)
    const pending = h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })
    h.setOwner(SSH)
    ack.resolve()
    await pending
    expect(h.publish).toHaveBeenCalledOnce()
    expect(h.starts()).toEqual([])
  })

  it('never decorates an orphan owner', async () => {
    const h = harness()
    h.setOwner({ selector: { kind: 'orphan' } })
    await h.writer.updateRun({ runId: 'run-1', status: 'dispatched' })
    expect(h.starts()).toEqual([])
  })
})
