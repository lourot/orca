import React from 'react'
import {
  List,
  ListTree,
  MessageSquare,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Settings2
} from 'lucide-react'
import type { SourceControlViewMode } from '../../../../../../shared/ui-chrome-types'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { unnestWorktrees } from '../../../sidebar/workspace-actions/parenting/worktree-unnest'
import { useSourceControlScopeOwner } from './worktree-scope'

export function SourceControlHeaderOverflowMenu({
  sourceControlViewMode,
  viewModeToggleDisabled,
  onToggleViewMode,
  onChangeBaseRef,
  onRefreshBranchCompare,
  branchCompareRefreshDisabled,
  diffCommentCount,
  onExpandNotes,
  onAddGeneralNote
}: {
  sourceControlViewMode: SourceControlViewMode
  viewModeToggleDisabled: boolean
  onToggleViewMode: () => void
  onChangeBaseRef: () => void
  onRefreshBranchCompare: () => void
  branchCompareRefreshDisabled: boolean
  diffCommentCount: number
  onExpandNotes: () => void
  onAddGeneralNote: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const scopeOwner = useSourceControlScopeOwner()
  const ownerWorktree = worktree ?? scopeOwner?.worktree

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className={triggerClassName ?? (ownerWorktree ? 'size-6' : 'size-7')}
              aria-label={t(
                'auto.components.right.sidebar.SourceControl.f71c4a8d90',
                'More source control actions'
              )}
            >
              <MoreHorizontal className="size-3.5 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          {t(
            'auto.components.right.sidebar.SourceControl.f71c4a8d90',
            'More source control actions'
          )}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="min-w-[180px]">
        <DropdownMenuItem disabled={viewModeToggleDisabled} onSelect={onToggleViewMode}>
          {sourceControlViewMode === 'tree' ? (
            <List className="size-3.5" />
          ) : (
            <ListTree className="size-3.5" />
          )}
          {viewModeLabel}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onChangeBaseRef}>
          <Settings2 className="size-3.5" />
          {t('auto.components.right.sidebar.SourceControl.476b77745b', 'Change Base Ref')}…
        </DropdownMenuItem>
        <DropdownMenuItem disabled={branchCompareRefreshDisabled} onSelect={onRefreshBranchCompare}>
          <RefreshCw className="size-3.5" />
          {t('auto.components.right.sidebar.SourceControl.ed34038d0d', 'Refresh branch compare')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {diffCommentCount > 0 ? (
          <DropdownMenuItem onSelect={onExpandNotes}>
            <MessageSquare className="size-3.5" />
            {t('auto.components.right.sidebar.SourceControl.cc474e0b8c', 'Notes')}
            <span className="ml-auto text-[11px] tabular-nums text-muted-foreground">
              {diffCommentCount}
            </span>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={onAddGeneralNote}>
          <Plus className="size-3.5" />
          {t('generalNotes.addEllipsis', 'Add note for the AI…')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
