import type { AutomationAuthorityRef } from '../../../../shared/automations/ownership/automation-owner-ref'
import type { AutomationRun } from '../../../../shared/automations/history/automation-run'
import {
  hostStableKey,
  ownerKey,
  toStableCatalogRef
} from '../../../../shared/automations/ownership/automation-owner-key'
import {
  capturedAutomationOwner,
  capturedAutomationOwnerKey,
  type AutomationCapturedOwner
} from './hosts/automation-captured-owner'
import type { AutomationHostCatalogEntry } from './hosts/automation-host-catalog-types'
import { resolveAutomationRunTarget } from './runs/automation-run-open-target'

export type AutomationRunAcquisition = {
  rowKey: string | null
  ownerKey: string | null
  authority: AutomationAuthorityRef | null
  capturedOwner?: AutomationCapturedOwner
}

/** Resolve historical sessions against the owner that supplied them, independently of selection. */
export function resolveAcquiredAutomationRunTarget(
  state: Parameters<typeof resolveAutomationRunTarget>[0],
  run: AutomationRun,
  acquisition: AutomationRunAcquisition,
  entries: readonly AutomationHostCatalogEntry[],
  owners: ReadonlyMap<string, AutomationCapturedOwner>
) {
  const acquiredOwner = acquisition.capturedOwner?.owner
  const entry = acquiredOwner
    ? entries.find(
        (candidate) => candidate.stableKey === hostStableKey(toStableCatalogRef(acquiredOwner))
      )
    : null
  const acquiredOwnerCurrent =
    !entry ||
    (entry.catalogState !== 'removed' &&
      (!entry.owner
        ? entry.catalogState === 'unhydrated'
        : !!acquiredOwner && ownerKey(entry.owner) === ownerKey(acquiredOwner)))
  const fresh =
    acquiredOwnerCurrent &&
    (!owners.has(acquisition.rowKey ?? '') ||
      acquisition.ownerKey ===
        capturedAutomationOwnerKey(capturedAutomationOwner(owners, acquisition.rowKey)))
  return resolveAutomationRunTarget(
    fresh ? state : { ...state, worktreesByRepo: {}, folderWorkspaces: [] },
    run,
    fresh ? acquisition.authority : null
  )
}

/** Workspace and snapshot fallbacks do not lead to the recorded agent session. */
export function hasAutomationRunSessionTarget(
  target: ReturnType<typeof resolveAutomationRunTarget>
): boolean {
  return (
    target.viewState.canOpen &&
    (target.viewState.availability === 'chat' ||
      (target.viewState.availability === 'terminal' &&
        (!!target.terminalTarget || !!target.ownerEnvironmentId)))
  )
}
