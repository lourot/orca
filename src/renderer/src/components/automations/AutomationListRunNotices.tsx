import { AutomationOwnerConflictNotice } from './hosts/AutomationOwnerConflictNotice'
import type { AutomationListRow } from './listing/automation-list-row-identity'
import type { AutomationActionNotice } from './hosts/automation-row-action-dispatch'
import type { AutomationHostRecoveryAction } from './hosts/automation-host-status-descriptors'

/** Keep failed history reads distinct from automations that have no retained session. */
export function AutomationListRunNotices({
  failures,
  onRetry,
  onRecover
}: {
  failures?: readonly { row: AutomationListRow; notice: AutomationActionNotice }[]
  onRetry?: () => void
  onRecover?: (row: AutomationListRow, action: AutomationHostRecoveryAction) => void
}): React.JSX.Element {
  return (
    <>
      {failures?.map(({ row, notice }) => (
        <AutomationOwnerConflictNotice
          key={row.key}
          notice={{
            message: `${row.automation.name}: ${notice.message}`,
            recovery: notice.recovery
          }}
          onRecover={(action) => (action === 'retry' ? onRetry?.() : onRecover?.(row, action))}
          className="mb-2"
        />
      ))}
    </>
  )
}
