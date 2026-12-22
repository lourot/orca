import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AutomationAuthorityRef } from '../../../../shared/automations/ownership/automation-owner-ref'
import type { AutomationRun } from '../../../../shared/automations/history/automation-run'
import { ownerKey } from '../../../../shared/automations/ownership/automation-owner-key'
import { compareAutomationRunsNewestFirst } from '../../../../shared/automations/history/automation-run-cursor'
import {
  capturedAutomationOwner,
  capturedAutomationOwnerKey
} from './hosts/automation-captured-owner'
import {
  getAutomationHostTargetKey,
  listAutomationRunsForTarget,
  type AutomationHostTarget
} from './hosts/automation-host-client'
import type { AutomationListRow } from './listing/automation-list-row-identity'
import {
  dispatchAutomationRunHistoryPage,
  type AutomationActionNotice,
  type AutomationDispatchContext
} from './hosts/automation-row-action-dispatch'
import {
  hasAutomationRunSessionTarget,
  type AutomationRunAcquisition
} from './automation-run-acquisition'
import type { resolveAutomationRunTarget } from './runs/automation-run-open-target'
import { subscribeAutomationHostInvalidation } from './hosts/automation-host-invalidation-window-events'
import { automationAuthorityCatalogKey } from './hosts/automation-host-catalog-types'

export type AutomationListRunTarget = {
  run: AutomationRun
  acquisition: AutomationRunAcquisition
}

type History = {
  row: AutomationListRow
  acquisition: AutomationRunAcquisition
  runs: AutomationRun[]
  nextCursor: string | null | undefined
  pending: boolean
  notice: AutomationActionNotice | null
}

type Input = {
  enabled: boolean
  rows: readonly AutomationListRow[]
  context: AutomationDispatchContext
  legacyTarget: (row: AutomationListRow) => AutomationHostTarget | null
  authorityForRow: (row: AutomationListRow) => AutomationAuthorityRef
  runTargetFor: (
    run: AutomationRun,
    acquisition: AutomationRunAcquisition
  ) => ReturnType<typeof resolveAutomationRunTarget>
  reloadToken: number
}

/** Keep the historical order while excluding workspace-only fallbacks. */
function newestSession(
  entry: History,
  resolveTarget: Input['runTargetFor']
): AutomationRun | undefined {
  return entry.runs.find((run) =>
    hasAutomationRunSessionTarget(resolveTarget(run, entry.acquisition))
  )
}

/** Find a retained session per listed owner without requiring the user to open run history first. */
export function useAutomationListRunTargets(input: Input) {
  const inputRef = useRef(input)
  useLayoutEffect(() => {
    inputRef.current = input
  })
  const [reload, setReload] = useState(0)
  const refresh = useCallback(() => setReload((value) => value + 1), [])
  const queryKey = JSON.stringify([
    input.reloadToken,
    reload,
    input.rows
      .map((row) =>
        JSON.stringify([
          row.key,
          row.automation.updatedAt,
          capturedAutomationOwnerKey(
            capturedAutomationOwner(input.context.capturedOwners, row.key)
          ),
          ownerKey({ authority: input.authorityForRow(row), selector: { kind: 'self' } }),
          getAutomationHostTargetKey(input.legacyTarget(row) ?? { kind: 'local' })
        ])
      )
      .sort()
  ])
  const [history, setHistory] = useState<{
    key: string
    rows: ReadonlyMap<string, History>
  }>({ key: '', rows: new Map() })
  const pumpRef = useRef<(() => void) | null>(null)
  const inFlightRef = useRef(0)

  useEffect(() => {
    if (!input.enabled) {
      setHistory({ key: '', rows: new Map() })
      return
    }
    const request = inputRef.current
    const rows = new Map<string, History>()
    for (const row of request.rows) {
      const captured = capturedAutomationOwner(request.context.capturedOwners, row.key)
      rows.set(row.key, {
        row,
        acquisition: {
          rowKey: row.key,
          ownerKey: capturedAutomationOwnerKey(captured),
          capturedOwner: captured,
          authority: captured.owner?.authority ?? captured.authority ?? request.authorityForRow(row)
        },
        runs: [],
        nextCursor: undefined,
        pending: false,
        notice: null
      })
    }
    let cancelled = false
    const publish = (): void => {
      if (!cancelled) {
        setHistory({
          key: queryKey,
          rows: new Map([...rows].map(([key, entry]) => [key, { ...entry }]))
        })
      }
    }
    const read = async (entry: History): Promise<void> => {
      inFlightRef.current++
      entry.pending = true
      const { row, acquisition } = entry
      const authority = acquisition.authority ?? request.authorityForRow(row)
      try {
        const result = await dispatchAutomationRunHistoryPage(
          request.context,
          { rowKey: row.key, automationId: row.automation.id },
          { limit: 100, ...(entry.nextCursor ? { cursor: entry.nextCursor } : {}) },
          async () => ({
            runs: await listAutomationRunsForTarget(
              request.legacyTarget(row) ?? { kind: 'local' },
              row.automation.id,
              authority.kind === 'runtime' ? authority.pairingRevision : undefined
            ),
            nextCursor: null
          }),
          authority
        )
        if (cancelled) {
          return
        }
        if (result.ok) {
          entry.runs = [
            ...new Map([...entry.runs, ...result.value.runs].map((run) => [run.id, run])).values()
          ].sort(compareAutomationRunsNewestFirst)
          entry.nextCursor = result.value.nextCursor
        } else {
          entry.notice = result.notice
        }
      } catch (error) {
        entry.notice = {
          message: error instanceof Error ? error.message : String(error),
          severity: 'failure',
          recovery: 'retry'
        }
      } finally {
        inFlightRef.current--
        entry.pending = false
        publish()
        pumpRef.current?.()
      }
    }
    const pump = (): void => {
      if (cancelled) {
        return
      }
      for (const entry of rows.values()) {
        if (inFlightRef.current >= 4) {
          break
        }
        if (
          !entry.pending &&
          !entry.notice &&
          entry.nextCursor !== null &&
          !newestSession(entry, inputRef.current.runTargetFor)
        ) {
          void read(entry)
        }
      }
    }
    pumpRef.current = pump
    publish()
    pump()
    return () => {
      cancelled = true
      pumpRef.current = null
    }
  }, [input.enabled, queryKey])

  useEffect(() => {
    pumpRef.current?.()
  })

  useEffect(() => {
    if (!input.enabled) {
      return
    }
    return subscribeAutomationHostInvalidation((event) => {
      const current = inputRef.current
      if (
        current.rows.some((row) => {
          const authority = current.authorityForRow(row)
          const selector =
            current.context.capturedOwners.get(row.key)?.selector ?? row.catalogRef?.selector
          return (
            automationAuthorityCatalogKey(authority) ===
              automationAuthorityCatalogKey(event.authority) &&
            (!event.selector ||
              (selector?.kind === event.selector.kind &&
                (event.selector.kind !== 'ssh' ||
                  (selector.kind === 'ssh' && selector.targetId === event.selector.targetId))))
          )
        })
      ) {
        refresh()
      }
    })
  }, [input.enabled, refresh])

  const targets = new Map<string, AutomationListRunTarget>()
  const failures: { row: AutomationListRow; notice: AutomationActionNotice }[] = []
  if (input.enabled && history.key === queryKey) {
    for (const [key, entry] of history.rows) {
      if (entry.notice) {
        failures.push({ row: entry.row, notice: entry.notice })
        continue
      }
      const run = newestSession(entry, input.runTargetFor)
      if (run) {
        targets.set(key, { run, acquisition: entry.acquisition })
      }
    }
  }
  return { targets, failures, refresh }
}
