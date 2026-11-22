import React, { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import { SidebarHeaderActions } from './sidebar-header-actions'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Bell } from 'lucide-react'
import { cn } from '@/lib/utils'
import { AgentQuestionIcon } from '@/components/AgentQuestionIcon'
import { useAgentBucketCounts } from '@/components/dashboard/useAgentBucketCounts'

type SidebarHeaderProps = {
  onWorkspaceBoardMenuOpenChange: (open: boolean) => void
}

const SidebarHeader = React.memo(function SidebarHeader({
  onWorkspaceBoardMenuOpenChange
}: SidebarHeaderProps) {
  // Subscribe this memoized header to locale changes before using translate().
  useTranslation()
  const groupBy = useAppStore((s) => s.groupBy)
  const activityOnly = useAppStore((s) => s.workspaceActivityOnly === true)
  const setActivityOnly = useAppStore((s) => s.setWorkspaceActivityOnly)
  const counts = useAgentBucketCounts()
  const activityBadgeId = useId()
  const activityCount = counts.attention || counts.working
  const activityStatusLabel = counts.attention
    ? translate('dashboardPopout.bucket.attention', 'Needs You')
    : counts.working
      ? translate('dashboardPopout.bucket.working', 'Working')
      : translate('dashboardPopout.bucket.idle', 'Idle')
  const sidebarTitle =
    groupBy === 'repo'
      ? translate('dashboard.sidebar.projects', 'Projects')
      : translate('dashboard.sidebar.workspaces', 'Workspaces')
  const activityLabel = activityOnly
    ? translate('workspace.activityFilter.off', 'Turn off activity filter')
    : translate('workspace.activityFilter.on', 'Filter workspaces with activity')

  return (
    <div className="mt-2 flex h-8 min-w-0 shrink-0 items-center justify-between gap-1.5 px-2">
      <div className="flex min-w-0 items-center gap-1">
        <span
          // Truncate localized titles because fixed-width actions cannot shrink inside the short header row.
          className="min-w-0 truncate select-none pl-2 pr-0.5 text-xs font-semibold text-muted-foreground/80"
          data-sidebar-section-title={groupBy === 'repo' ? 'projects' : 'workspaces'}
        >
          {sidebarTitle}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className={cn(
                  'w-8 text-muted-foreground',
                  activityOnly &&
                    'bg-foreground/10 text-foreground hover:bg-foreground/15 dark:hover:bg-foreground/15'
                )}
                aria-label={activityLabel}
                aria-pressed={activityOnly}
                aria-describedby={activityBadgeId}
                onClick={() => setActivityOnly(!activityOnly)}
              >
                <span className="relative h-5 w-6 shrink-0">
                  <Bell className="absolute left-0 top-1 size-3" />
                  <span
                    className="pointer-events-none absolute inset-0"
                    id={activityBadgeId}
                    aria-label={`${activityStatusLabel}: ${activityCount}`}
                  >
                    <span className="absolute right-0 top-0 flex h-2 w-3 items-center justify-center">
                      {counts.attention > 0 ? (
                        <AgentQuestionIcon className="size-2" />
                      ) : (
                        <span
                          className={cn(
                            'size-1 rounded-full',
                            counts.working > 0 ? 'bg-(--status-warning)' : 'bg-muted-foreground'
                          )}
                        />
                      )}
                    </span>
                    <span className="absolute right-0 top-2.5 flex h-2.5 w-3 items-center justify-center">
                      <span
                        className={cn(
                          'icon-superscript-count',
                          activityCount > 99 && 'origin-center scale-x-65'
                        )}
                        data-multiple-digits={activityCount > 9}
                      >
                        {activityCount > 99 ? '99+' : activityCount}
                      </span>
                    </span>
                  </span>
                </span>
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={6}>
            {activityLabel}
          </TooltipContent>
        </Tooltip>
        <SidebarHeaderActions onWorkspaceBoardMenuOpenChange={onWorkspaceBoardMenuOpenChange} />
      </div>
    </div>
  )
})

export default SidebarHeader
