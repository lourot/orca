// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AutomationListLocalRow } from './AutomationListLocalRow'
import { makeAutomation, makeAutomationListRow, makeStoreState } from './automations-page-fixtures'

/** Render the actual row to catch accidental detail navigation from the nested control. */
function renderRow({ enabled = true, session = true } = {}) {
  const fixtures = makeStoreState()
  const onSelect = vi.fn()
  const onViewRun = vi.fn()
  const onRunNow = vi.fn()
  render(
    <TooltipProvider>
      <AutomationListLocalRow
        row={makeAutomationListRow({ automation: makeAutomation({ enabled }) })}
        selectedRowKey={null}
        isSelectedLocal={true}
        lastRunByAutomationId={new Map()}
        relativeNow={Date.now()}
        repoMap={fixtures.repoMap}
        worktreeMap={fixtures.worktreeMap}
        projectHostSetups={[]}
        sshConnectionStates={new Map()}
        runtimeStatusByEnvironmentId={new Map()}
        hostTargetFor={() => null}
        automationSourceHostAvailabilityByRowKey={new Map()}
        onSelect={onSelect}
        onRunNow={onRunNow}
        onViewRun={session ? onViewRun : undefined}
        onEdit={vi.fn()}
        onDuplicate={vi.fn()}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
      />
    </TooltipProvider>
  )
  return { onSelect, onViewRun, onRunNow }
}

afterEach(cleanup)

describe('Automation view run shortcut', () => {
  it.each(['mouse', 'Enter', 'Space'])(
    'opens the session with %s without selecting or running the automation',
    async (key) => {
      const callbacks = renderRow()
      const button = screen.getByRole('button', { name: 'View run' })
      const user = userEvent.setup()
      if (key === 'mouse') {
        await user.click(button)
      } else {
        button.focus()
        await user.keyboard(key === 'Enter' ? '{Enter}' : ' ')
      }
      expect(callbacks.onViewRun).toHaveBeenCalledTimes(1)
      expect(callbacks.onSelect).not.toHaveBeenCalled()
      expect(callbacks.onRunNow).not.toHaveBeenCalled()
    }
  )

  it('offers a paused automation session even when run ahead is absent', () => {
    renderRow({ enabled: false })
    expect(screen.getByRole('button', { name: 'View run' }).hasAttribute('disabled')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Run ahead of schedule' })).toBeNull()
  })

  it('omits the shortcut when no session was resolved', () => {
    renderRow({ session: false })
    expect(screen.queryByRole('button', { name: 'View run' })).toBeNull()
  })
})
