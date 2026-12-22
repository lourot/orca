import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OpenCodeUsagePersistedState } from './types'

const { getPathMock } = vi.hoisted(() => ({
  getPathMock: vi.fn(() => '/tmp/orca-test-userdata')
}))

vi.mock('electron', () => ({
  app: {
    getPath: getPathMock
  }
}))

vi.mock('../usage/usage-scan-worker-spawn', () => ({
  scanOpenCodeUsageDatabasesViaWorker: vi.fn(),
  splitUsageCacheFileViaWorker: vi.fn()
}))

vi.mock('./ccusage-open-code-monthly-cost', () => ({
  fetchOpenCodeMonthlyCost: vi.fn(async (monthlyCapUsd: number) => ({
    status: 'ok',
    month: '2026-09',
    estimatedCostUsd: 20,
    monthlyCapUsd,
    usedPercent: (20 / monthlyCapUsd) * 100,
    updatedAt: Date.now(),
    error: null
  }))
}))

import { OpenCodeUsageStore, initOpenCodeUsagePath } from './store'
import { OPENCODE_USAGE_SCHEMA_VERSION } from './opencode-usage-provider'

function getDefaultState(): OpenCodeUsagePersistedState {
  return {
    schemaVersion: OPENCODE_USAGE_SCHEMA_VERSION,
    worktreeFingerprint: null,
    processedDatabases: [],
    sessions: [],
    dailyAggregates: [],
    openCodeMonthlyCapUsd: 300,
    openCodeMonthlyCost: null,
    scanState: {
      enabled: false,
      lastScanStartedAt: null,
      lastScanCompletedAt: null,
      lastScanError: null
    }
  }
}

function createStoreWithState(state: Partial<OpenCodeUsagePersistedState>): OpenCodeUsageStore {
  const store = new OpenCodeUsageStore({
    getRepos: () => [],
    getAllWorktreeMeta: () => ({})
  })

  ;(store as unknown as { state: OpenCodeUsagePersistedState }).state = {
    ...getDefaultState(),
    ...state
  }

  return store
}

describe('OpenCodeUsageStore', () => {
  let tempUserData: string

  beforeEach(() => {
    tempUserData = mkdtempSync(join(tmpdir(), 'orca-opencode-usage-store-'))
    getPathMock.mockReturnValue(tempUserData)
    initOpenCodeUsagePath()
  })

  afterEach(() => {
    rmSync(tempUserData, { recursive: true, force: true })
  })

  it('persists the OpenCode monthly cap and recomputes its percentage', async () => {
    const store = createStoreWithState({
      openCodeMonthlyCost: {
        status: 'ok',
        month: '2026-04',
        estimatedCostUsd: 20,
        monthlyCapUsd: 300,
        usedPercent: 6.666666666666667,
        updatedAt: Date.now(),
        error: null
      }
    })

    await store.setOpenCodeMonthlyCap(400)

    expect(store.getSnapshot('all', '30d').summary.openCodeMonthlyCost).toMatchObject({
      estimatedCostUsd: 20,
      monthlyCapUsd: 400,
      usedPercent: 5
    })
  })
})
