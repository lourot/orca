import type { AutomationListRow } from './listing/automation-list-row-identity'
import type { AutomationActionNotice } from './hosts/automation-row-action-dispatch'
import type { AutomationHostRecoveryAction } from './hosts/automation-host-status-descriptors'
import type { AutomationListRunTarget } from './use-automation-list-run-targets'
import { AutomationListRunNotices } from './AutomationListRunNotices'

/** List panel props the fork adds: duplication and each row's retained run (View run). */
export type AutomationListRunTargetProps = {
  duplicateAutomation: (row: AutomationListRow) => void
  runTargets?: ReadonlyMap<string, AutomationListRunTarget>
  runTargetFailures?: readonly { row: AutomationListRow; notice: AutomationActionNotice }[]
  onViewRun?: (target: AutomationListRunTarget) => void
  onRetryRunTargets?: () => void
  onRecoverRunTarget?: (row: AutomationListRow, action: AutomationHostRecoveryAction) => void
}

/** A row's View run action, present only while that row has an accessible retained run. */
export function viewRunForTargets(
  props: AutomationListRunTargetProps
): (rowKey: string) => (() => void) | undefined {
  return (rowKey) => {
    const target = props.runTargets?.get(rowKey)
    const viewRun = props.onViewRun
    return target && viewRun ? () => viewRun(target) : undefined
  }
}

/** Run-target lookup failures under the list toolbar, with retry and host recovery. */
export function RunTargetNotices({
  panel
}: {
  panel: AutomationListRunTargetProps
}): React.JSX.Element {
  return (
    <AutomationListRunNotices
      failures={panel.runTargetFailures}
      onRetry={panel.onRetryRunTargets}
      onRecover={panel.onRecoverRunTarget}
    />
  )
}

/** Row edit, duplicate and View run actions, spread into the list's shared row props. */
export function rowActions(
  props: AutomationListRunTargetProps & { openEditDialog: (row: AutomationListRow) => void }
) {
  return {
    onEdit: props.openEditDialog,
    onDuplicate: props.duplicateAutomation,
    viewRunFor: viewRunForTargets(props)
  }
}

/** The toolbar's unchecked-hosts line followed by the run-target notices. */
export function withRunTargetNotices(
  panel: AutomationListRunTargetProps,
  uncheckedHosts: React.ReactNode
): React.JSX.Element {
  return (
    <>
      {uncheckedHosts}
      <RunTargetNotices panel={panel} />
    </>
  )
}
