// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  DailyAgentActivitySnapshot,
  StatsSummary
} from '../../../../shared/diagnostics/process-stats-types'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { TooltipProvider } from '../ui/tooltip'
import { StatsPane } from './StatsPane'

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: vi.fn() }))
// fork: the stats host lives in the store now, so the real slices decide which host's replies count.
vi.mock('../../store', async () => ({
  useAppStore: (await import('../../store/testing/app-store-test-fixture')).createTestStore()
}))
vi.mock('./UsageOverviewPane', () => ({ UsageOverviewPane: () => null }))

/** Each host reports different totals so the active source is observable in the UI. */
function lifetime(agents: number): StatsSummary {
  return { totalAgentsSpawned: agents, totalPRsCreated: 0, totalAgentTimeMs: 0, firstEventAt: null }
}

/** A host with old history offers an import, while a newly started host has none. */
function daily(historySince: string | null): DailyAgentActivitySnapshot {
  return {
    today: '2026-10-15',
    trackingSince: '2026-10-15',
    historySince,
    importStatus: 'idle',
    measured: [],
    estimate: null
  }
}

describe('Stats & Usage host scope', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('discards late cards and activity replies after moving to another Settings host', async () => {
    const oldReplies = new Map<string, (reply: StatsSummary | DailyAgentActivitySnapshot) => void>()
    vi.mocked(callRuntimeRpc).mockImplementation((target, method) => {
      if (target.kind === 'environment' && target.environmentId === 'first') {
        return new Promise((resolve) => oldReplies.set(method, resolve))
      }
      return Promise.resolve(method === 'stats.summary' ? lifetime(22) : daily(null))
    })

    const pane = (environmentId: string) => (
      <TooltipProvider>
        <StatsPane host={{ target: { kind: 'environment', environmentId }, name: null }} />
      </TooltipProvider>
    )
    const { rerender } = render(pane('first'))
    await waitFor(() => expect(oldReplies.size).toBe(2))
    rerender(pane('second'))
    await screen.findByText('22', { exact: true })
    await screen.findByRole('region', { name: 'Daily activity charts' })

    await act(async () => {
      oldReplies.get('stats.summary')?.(lifetime(11))
      oldReplies.get('stats.dailyActivity')?.(daily('2026-10-01'))
    })
    expect(screen.queryByText('11', { exact: true })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Import historical estimates' })).toBeNull()
  })
})
