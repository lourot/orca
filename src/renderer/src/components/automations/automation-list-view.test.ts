import { describe, expect, it } from 'vitest'
import type { Automation } from '../../../../shared/automations/automation-definition'
import type { AutomationRunStatus } from '../../../../shared/automations/history/automation-run'
import type {
  ExternalAutomationJob,
  ExternalAutomationManager
} from '../../../../shared/automations/external/external-automation'
import {
  applyAutomationListView,
  EMPTY_AUTOMATION_LIST_FILTER,
  nextAutomationListSort
} from './listing/automation-list-view'
import type { AutomationListRow } from './listing/automation-list-row-identity'
import type { ExternalAutomationListEntry } from './external/external-automation-list-entries'

function makeAutomation(overrides: Partial<Automation> = {}): Automation {
  return {
    id: 'automation-1',
    name: 'Zebra job',
    prompt: 'run',
    precheck: null,
    agentId: 'codex',
    projectId: 'repo-1',
    executionTargetType: 'local',
    executionTargetId: 'local',
    schedulerOwner: 'local_host_service',
    workspaceMode: 'existing',
    workspaceId: 'worktree-1',
    baseBranch: null,
    reuseSession: false,
    timezone: 'UTC',
    rrule: 'FREQ=DAILY',
    dtstart: 1,
    enabled: true,
    nextRunAt: 2,
    missedRunPolicy: 'run_once_within_grace',
    missedRunGraceMinutes: 720,
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  }
}

function makeExternalEntry(
  overrides: Partial<ExternalAutomationJob> = {}
): ExternalAutomationListEntry {
  const manager: ExternalAutomationManager = {
    id: 'manager-1',
    provider: 'openclaw',
    label: 'Local OpenClaw',
    targetLabel: 'Local',
    target: { type: 'local' },
    status: 'available',
    error: null,
    canManage: true,
    jobs: []
  }
  const job: ExternalAutomationJob = {
    id: 'job-1',
    managerId: manager.id,
    provider: 'openclaw',
    name: 'Alpha digest',
    schedule: '0 9 * * 1-5',
    rawSchedule: null,
    enabled: true,
    state: 'enabled',
    prompt: null,
    promptPreview: '',
    nextRunAt: null,
    lastRunAt: '2026-08-12T01:00:00Z',
    lastStatus: 'failed',
    lastError: null,
    workdir: null,
    runCount: 1,
    runs: [],
    ...overrides
  }
  return {
    key: `${manager.id}:${job.id}`,
    scope: {
      owner: { authority: { kind: 'desktop' }, selector: { kind: 'self' } },
      provider: manager.provider
    },
    manager,
    job
  }
}

/** A catalog row with an optional projected last-run status, keyed like a real host row. */
function makeCatalogRow(
  id: string,
  overrides: Partial<Automation> = {},
  lastRunStatus?: AutomationRunStatus
): AutomationListRow {
  return {
    key: `row|host|${id}`,
    automation: makeAutomation({ id, ...overrides }),
    hostLabel: 'This computer',
    usageSummary: lastRunStatus
      ? {
          knownRuns: 1,
          unavailableRuns: 0,
          inputTokens: 0,
          outputTokens: 0,
          cacheTokens: 0,
          reasoningOutputTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: null,
          lastRunStatus,
          lastRunAt: 111
        }
      : null
  }
}

const rowKey = (id: string): string => `row|host|${id}`

describe('automation-list-view', () => {
  it('keeps next run soonest first and returns to ascending name order', () => {
    const nextRun = nextAutomationListSort({ field: 'lastRun', direction: 'desc' }, 'nextRun')
    expect(nextRun).toEqual({ field: 'nextRun', direction: 'asc' })
    expect(nextAutomationListSort(nextRun, 'nextRun')).toBe(nextRun)
    expect(nextAutomationListSort(nextRun, 'name')).toEqual({ field: 'name', direction: 'asc' })
  })

  it('sorts Orca and external jobs by next scheduled instant with unscheduled rows last', () => {
    const tied = makeCatalogRow('shared', {
      name: 'Beta tie',
      nextRunAt: Date.parse('2026-08-12T09:00:00Z')
    })
    const items = applyAutomationListView({
      rows: [
        makeCatalogRow('later', {
          name: 'Alpha later',
          nextRunAt: Date.parse('2026-08-12T10:00:00Z')
        }),
        { ...tied, key: 'row|remote|shared' },
        tied,
        makeCatalogRow('paused', { enabled: false, nextRunAt: 1 }),
        makeCatalogRow('zero', { nextRunAt: 0 }),
        makeCatalogRow('invalid', { nextRunAt: Infinity })
      ],
      externalEntries: [
        makeExternalEntry({
          id: 'earliest',
          name: 'Zebra earliest',
          nextRunAt: '2026-08-12T11:30:00+03:00'
        }),
        makeExternalEntry({ id: 'latest', nextRunAt: '2026-08-12T07:30:00-03:00' }),
        makeExternalEntry({ id: 'missing' }),
        makeExternalEntry({ id: 'invalid', nextRunAt: 'unknown' }),
        makeExternalEntry({ id: 'paused', enabled: false, nextRunAt: '2026-08-12T08:00:00Z' })
      ],
      filter: EMPTY_AUTOMATION_LIST_FILTER,
      sort: { field: 'nextRun', direction: 'asc' },
      locale: 'en'
    })

    expect(items.map((item) => item.id)).toEqual([
      'manager-1:earliest',
      tied.key,
      'row|remote|shared',
      rowKey('later'),
      'manager-1:latest',
      'manager-1:invalid',
      'manager-1:missing',
      'manager-1:paused',
      rowKey('invalid'),
      rowKey('paused'),
      rowKey('zero')
    ])
  })
})
