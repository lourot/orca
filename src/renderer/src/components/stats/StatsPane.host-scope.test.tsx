// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  DailyAgentActivitySnapshot,
  StatsSummary
} from '../../../../shared/process-stats-types'
import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { TooltipProvider } from '../ui/tooltip'
import { StatsPane } from './StatsPane'

vi.mock('@/runtime/runtime-rpc-client', () => ({ callRuntimeRpc: vi.fn() }))
vi.mock('../../store', () => {
  const state = {
    statsSummary: null,
    fetchStatsSummary: vi.fn(),
    recordFeatureInteraction: vi.fn()
  }
  return { useAppStore: (select: (store: typeof state) => unknown) => select(state) }
})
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
        <StatsPane
          hostScope={{ target: { kind: 'environment', environmentId }, available: true }}
        />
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
