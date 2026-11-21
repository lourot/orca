import { ArrowUpRight, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import type { Automation } from '../../../../shared/automations-types'
import { formatUiAutomationScheduleTitle } from './automation-schedule-label'
import { AutomationRunAheadButton } from './AutomationRunAheadButton'

/** The schedule column; the title spells out a custom cron rule the label abbreviates. */
export function AutomationScheduleCell({
  rrule,
  label
}: {
  rrule: string
  label: string
}): React.JSX.Element {
  return (
    <span
      className="min-w-0 truncate text-muted-foreground"
      title={formatUiAutomationScheduleTitle(rrule, label)}
    >
      {label}
    </span>
  )
}

/** The next-run column with direct run and session actions. */
export function AutomationNextRunCell({
  automation,
  label,
  now,
  disabled,
  onRun,
  onViewRun
}: {
  automation: Automation
  label: string
  now: number
  disabled: boolean
  onRun: () => void | Promise<void>
  onViewRun?: () => void
}): React.JSX.Element {
  const viewLabel = translate('auto.components.automations.runViewState.viewRun', 'View run')
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className="min-w-0 truncate text-muted-foreground" title={label}>
        {label}
      </span>
      <AutomationRunAheadButton
        automation={automation}
        now={now}
        disabled={disabled}
        onRun={onRun}
      />
      {onViewRun ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={viewLabel}
              onClick={(event) => {
                event.stopPropagation()
                onViewRun()
              }}
            >
              <ArrowUpRight aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {viewLabel}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  )
}

/** The row's dropdown entry that copies the automation's saved configuration into a new one. */
export function AutomationDuplicateDropdownItem({
  disabled,
  onSelect
}: {
  disabled: boolean
  onSelect: () => void
}): React.JSX.Element {
  return (
    <DropdownMenuItem disabled={disabled} onSelect={onSelect}>
      <Copy className="size-3.5" />
      {translate('automations.duplicate.action', 'Duplicate')}
    </DropdownMenuItem>
  )
}
