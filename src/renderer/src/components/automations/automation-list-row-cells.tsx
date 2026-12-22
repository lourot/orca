import { ArrowUpRight, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import type { Automation } from '../../../../shared/automations/automation-definition'
import { AutomationRunAheadButton } from './AutomationRunAheadButton'

/** Direct run and session actions beside the next-run label. */
export function AutomationRowRunControls({
  automation,
  now,
  disabled,
  onRun,
  onViewRun
}: {
  automation: Automation
  now: number
  disabled: boolean
  onRun: () => void | Promise<void>
  onViewRun?: () => void
}): React.JSX.Element {
  const viewLabel = translate('auto.components.automations.runViewState.viewRun', 'View run')
  return (
    <span className="flex shrink-0 items-center gap-1">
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

/** Context-menu props for Duplicate, in the shape of the row's `MenuItem`. */
export function duplicateMenuItemProps(duplicate: { disabled: boolean; onSelect: () => void }) {
  return {
    ...duplicate,
    icon: <Copy className="size-3.5" />,
    label: translate('automations.duplicate.action', 'Duplicate')
  }
}
