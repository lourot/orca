import React from 'react'
import { createPortal } from 'react-dom'
import type { GitBranchCompareSummary } from '../../../../../../shared/git/diff/git-diff-compare-types'
import type { GitBranchLineTotal } from '../../../../../../shared/git/status/git-status-types'
import type { SourceControlViewMode } from '../../../../../../shared/ui-chrome/ui-chrome-types'
import type { HostedReviewInfo } from '../../../../../../shared/source-control/hosted-review/hosted-review-contracts'
import type { PrimaryAction } from '../review/source-control-primary-action-types'
import type { WorktreeGitIdentityDisplay } from '../../../../../../shared/worktree/row-display/git-identity-display'
import {
  HostedReviewToolbarLink,
  CreatePrHeaderButton,
  SuppressedGitHubPRToolbar
} from './header-review-actions'
import { SourceControlBranchContextRow } from './branch-context-row'
import {
  SourceControlHeaderOverflowMenu,
  type SourceControlPanelActions
} from './header-overflow-menu'
import { useSourceControlHeaderActionsSlot } from './header-actions-slot'
import { useSourceControlScope } from './worktree-scope'
import { SourceControlViewModeToggle } from './view-mode-toggle'
import {
  SourceControlFilterRow,
  SourceControlFilterToggle,
  useSourceControlFilterToggleFocus,
  type SourceControlFileFilterProps
} from './file-filter-controls'

type SourceControlHeaderToolbarProps = SourceControlFileFilterProps & {
  visibleCreatePrHeaderAction: PrimaryAction | null
  hostedReview: HostedReviewInfo | null
  onCreatePrHeaderClick: () => void
  onOpenHostedReviewInChecks: () => void
  suppressedGitHubPRNumber: number | null
  onRelinkSuppressedGitHubPR: () => void
  panelActions: SourceControlPanelActions
  onRefreshBranchCompare: () => void
  branchCompareRefreshDisabled: boolean
  diffCommentCount: number
  onExpandNotes: () => void
  onAddGeneralNote: () => void
  branchSummary: GitBranchCompareSummary | null
  compareBaseRef: string | null
  headControl?: React.ReactNode
  headDisplay?: WorktreeGitIdentityDisplay | null
  branchLineTotal?: GitBranchLineTotal | null
}

function renderOverflowMenu(
  props: Pick<
    SourceControlHeaderToolbarProps,
    | 'sourceControlViewMode'
    | 'viewModeToggleDisabled'
    | 'onToggleViewMode'
    | 'onChangeBaseRef'
    | 'onRefreshBranchCompare'
    | 'branchCompareRefreshDisabled'
    | 'diffCommentCount'
    | 'onExpandNotes'
    | 'onAddGeneralNote'
  >
): React.JSX.Element {
  return <SourceControlHeaderOverflowMenu {...props} />
}

export function SourceControlHeaderToolbar({
  filterQuery,
  filterExpanded,
  onFilterQueryChange,
  onFilterExpandedChange,
  visibleCreatePrHeaderAction,
  hostedReview,
  onCreatePrHeaderClick,
  onOpenHostedReviewInChecks,
  suppressedGitHubPRNumber,
  onRelinkSuppressedGitHubPR,
  panelActions,
  onRefreshBranchCompare,
  branchCompareRefreshDisabled,
  diffCommentCount,
  onExpandNotes,
  onAddGeneralNote,
  branchSummary,
  compareBaseRef,
  headDisplay = null,
  headControl,
  manualReviewUrl,
  branchLineTotal
}: SourceControlHeaderToolbarProps): React.JSX.Element {
  const t = useTranslate()
  const filterInputRef = useRef<HTMLInputElement>(null)
  const normalizedFilter = filterQuery.trim()
  const showCollapsedToolbar = !filterExpanded
  const overflowProps = {
    sourceControlViewMode,
    viewModeToggleDisabled,
    onToggleViewMode,
    onChangeBaseRef,
    onRefreshBranchCompare,
    branchCompareRefreshDisabled,
    diffCommentCount,
    onExpandNotes,
    onAddGeneralNote
  }

  if (toolsInFileListHeader) {
    return <SourceControlHeaderBlock>{branchContext}</SourceControlHeaderBlock>
  }

  // Folders without Git history have no file-list header, so their tools keep a header row.
  return (
    <div className="border-b border-border px-3 pt-1.5 pb-1">
      <div
        className="flex min-w-0 items-center gap-1"
        data-filter-expanded={filterExpanded ? 'true' : 'false'}
      >
        {filterExpanded ? (
          <SourceControlFilterRow {...filterProps} onCollapsed={onCollapsed} />
        ) : (
          <>
            <span className="min-w-0 flex-1" aria-hidden="true" />
            {graphControl}
            <SourceControlFilterToggle {...filterProps} embedded={false} ref={toggleRef} />
            <SourceControlViewModeToggle panelActions={panelActions} className="size-7" />
            <SourceControlHeaderOverflowMenu panelActions={panelActions} />
          </>
        )}
      </div>
      {branchContext}
    </div>
  )
}

/** Renders its block only when a child has content, so an empty header leaves no padded strip. */
function SourceControlHeaderBlock({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex flex-col px-3 py-1 empty:hidden" data-testid="source-control-header">
      {children}
    </div>
  )
}

export function shouldShowSourceControlCompareUnavailableCard(
  summary: GitBranchCompareSummary | null | undefined,
  hasUncommittedEntries: boolean,
  hasBranchEntries: boolean,
  hasFilter: boolean
): boolean {
  if (!summary || summary.status === 'loading' || summary.status === 'ready' || hasFilter) {
    return false
  }
  return !hasUncommittedEntries && !hasBranchEntries
}

export function getNextSourceControlViewMode(mode: SourceControlViewMode): SourceControlViewMode {
  return mode === 'list' ? 'tree' : 'list'
}
