import { defineFixture } from '../../component-fixtures/component-fixture'
import { AutomationListLocalRow } from './AutomationListLocalRow'
import { AutomationListTableHeader } from './AutomationListTableHeader'
import { AutomationListRunNotices } from './AutomationListRunNotices'
import {
  buildAutomationListViewItems,
  sortAutomationListViewItems,
  type AutomationListSort
} from './automation-list-view'
import {
  makeAutomation,
  makeAutomationListRow,
  makeRun,
  makeStoreState
} from './automations-page-fixtures'

const now = Date.UTC(2026, 10, 1, 12)
const fixtures = makeStoreState()
const rows = [
  makeAutomation({
    id: 'both',
    name: 'Nightly review',
    nextRunAt: now + 10 * 3_600_000,
    minMinutesSinceLastRun: 960
  }),
  makeAutomation({ id: 'session', name: 'Paused review with a retained session', enabled: false }),
  makeAutomation({ id: 'empty', name: 'No retained session', nextRunAt: now + 12 * 3_600_000 }),
  makeAutomation({ id: 'unavailable', name: 'Host unavailable', nextRunAt: now + 12 * 3_600_000 })
].map((automation) => makeAutomationListRow({ automation }))

/** Exercise both actions, session-only and absent states in the real table layout. */
function renderRows(sort: AutomationListSort | null = null) {
  const sortedRows = sortAutomationListViewItems(
    buildAutomationListViewItems({ rows, externalEntries: [] }),
    sort,
    'en'
  ).flatMap((item) => (item.kind === 'local' ? [item.row] : []))
  return (
    <div className="p-4">
      <AutomationListRunNotices
        failures={[
          {
            row: rows[3],
            notice: {
              message: 'Run history could not be loaded.',
              recovery: 'retry',
              severity: 'failure'
            }
          }
        ]}
        onRetry={() => undefined}
      />
      <div className="scrollbar-sleek overflow-auto">
        <div className="w-fit min-w-full">
          <AutomationListTableHeader sort={sort} onSort={() => undefined} />
          {sortedRows.map((row) => (
            <AutomationListLocalRow
              key={row.key}
              row={row}
              selectedRowKey={null}
              isSelectedLocal={true}
              lastRunByAutomationId={
                new Map(
                  ['both', 'session'].map((id) => [
                    id,
                    makeRun({
                      automationId: id,
                      createdAt: now - 3_600_000,
                      dispatchedAt: now - 3_600_000,
                      scheduledFor: now - 3_600_000
                    })
                  ])
                )
              }
              relativeNow={now}
              repoMap={fixtures.repoMap}
              worktreeMap={fixtures.worktreeMap}
              projectHostSetups={[]}
              sshConnectionStates={new Map()}
              runtimeStatusByEnvironmentId={new Map()}
              hostTargetFor={() => null}
              automationSourceHostAvailabilityByRowKey={new Map()}
              onSelect={() => undefined}
              onRunNow={() => undefined}
              onViewRun={
                ['both', 'session'].includes(row.automation.id) ? () => undefined : undefined
              }
              onEdit={() => undefined}
              onDuplicate={() => undefined}
              onToggle={() => undefined}
              onDelete={() => undefined}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

export const desktop = defineFixture({ width: 1320, render: () => renderRows() })
export const nextRun = defineFixture({
  width: 1320,
  render: () => renderRows({ field: 'nextRun', direction: 'asc' })
})
export const narrow = defineFixture({ width: 390, render: () => renderRows() })
export const narrowActions = defineFixture({
  width: 390,
  render: () => renderRows(),
  interact: (frame) => {
    frame
      .querySelector<HTMLButtonElement>('[aria-label="View run"]')
      ?.scrollIntoView({ inline: 'nearest' })
  }
})
export const keyboard = defineFixture({
  width: 1320,
  render: () => renderRows(),
  interact: (frame) => {
    frame.querySelector<HTMLButtonElement>('[aria-label="View run"]')?.focus()
  }
})
