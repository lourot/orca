import React from 'react'
import { CornerDownRight } from 'lucide-react'

import { DetachedHeadBadge } from '@/components/DetachedHeadBadge'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import CacheTimer from '../activity/CacheTimer'
import { WorktreeHostContextBadge } from '../host/WorktreeHostContextBadge'
import { useWslHostDistro, WslHostMark } from '@/components/wsl-host-mark/WslHostMark'
import { getWorktreeExecutionHostId } from '../../../../../../shared/execution-host'
import { TruncatedSidebarLabel } from '../../truncated-sidebar-label'
import {
  WorktreeCardConflictBadge,
  WorktreeCardFolderPath,
  WorktreeCardMetaRepoBadge
} from './worktree-card-meta-items'
import type { WorktreeCardPresentation } from '../surface/worktree-card-presentation'
import type { WorktreeCardController } from '../controller/use-worktree-card-controller'
import type { WorktreeBaseDivergence } from '../../worktree-list/listing/use-worktree-base-divergence'
import {
  formatAheadOfTitle,
  formatBehindOfTitle,
  formatSourceControlRefLabel
} from '../../../right-sidebar/source-control/panel/branch-context-stats'

// Why the modified token: same yellow as the uncommitted-changes dot, so drift reads as git state.
export function WorktreeCardBaseDivergence({
  divergence,
  tooltipEnabled
}: {
  divergence: WorktreeBaseDivergence
  tooltipEnabled: boolean
}): React.JSX.Element {
  const { ahead, behind, baseRef } = divergence
  const baseLabel = formatSourceControlRefLabel(baseRef)
  const description = [
    behind > 0 ? formatBehindOfTitle(behind, baseLabel) : null,
    ahead > 0 ? formatAheadOfTitle(ahead, baseLabel) : null
  ]
    .filter(Boolean)
    .join(', ')
  const counts = (
    <span
      className="flex min-w-0 items-center gap-1 pl-1 font-mono text-2xs font-bold leading-none text-[color:var(--git-decoration-modified)] tabular-nums"
      data-worktree-card-base-divergence=""
    >
      <CornerDownRight className="size-3 shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate font-normal opacity-80" data-worktree-card-base-ref="">
        {baseLabel}
      </span>
      <span className="shrink-0" aria-hidden="true">
        {[behind > 0 ? `↓${behind}` : null, ahead > 0 ? `↑${ahead}` : null]
          .filter(Boolean)
          .join(' ')}
      </span>
      <span className="sr-only">{description}</span>
    </span>
  )
  if (!tooltipEnabled) {
    return counts
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{counts}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={8}>
        {description}
      </TooltipContent>
    </Tooltip>
  )
}

export function WorktreeCardMetaRow({
  card,
  presentation
}: {
  card: WorktreeCardController
  presentation: WorktreeCardPresentation
}): React.JSX.Element {
  const {
    worktree,
    repo,
    identityDisplay,
    isFolder,
    newCardStyle,
    branch,
    detachedHeadDisplay,
    conflictOperation,
    cacheStartedAt,
    cacheTtlMs,
    baseDivergence
  } = card
  const {
    showRepoBadgeInMetaRow,
    showHostContextBadge,
    contextLabel,
    showIdentityInNewCard,
    hasHoverDetails,
    showBranch,
    showDetachedHeadInMetaRow,
    showConflictOperationBadge,
    showBaseDivergence,
    hasPrimaryMetaRow,
    showMetaRowDetails,
    detailsAndPorts
  } = presentation
  const wslDistro = useWslHostDistro(
    showHostContextBadge ? getWorktreeExecutionHostId(worktree, repo) : null
  )

  return (
    <div className="flex min-w-0 flex-col gap-1" data-worktree-card-meta-row="">
      {hasPrimaryMetaRow && (
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
            {showRepoBadgeInMetaRow && repo && <WorktreeCardMetaRepoBadge repo={repo} />}

            {showHostContextBadge &&
              (wslDistro ? (
                <WslHostMark distro={wslDistro} />
              ) : (
                <WorktreeHostContextBadge label={contextLabel ?? ''} />
              ))}

            {showIdentityInNewCard ? (
              <TruncatedSidebarLabel
                text={identityDisplay!}
                className="text-[11px] text-muted-foreground leading-none"
                tooltipEnabled={!hasHoverDetails}
              />
            ) : isFolder && !newCardStyle ? (
              <WorktreeCardFolderPath path={worktree.path} />
            ) : showBranch ? (
              <TruncatedSidebarLabel
                text={branch}
                className="text-[11px] text-muted-foreground leading-none"
                // Why: whole-card details hover already shows full identity; a nested tooltip would compete for it.
                tooltipEnabled={!hasHoverDetails}
              />
            ) : showDetachedHeadInMetaRow && detachedHeadDisplay ? (
              <DetachedHeadBadge
                display={detachedHeadDisplay}
                label="sidebar"
                side="right"
                className="h-[16px]"
              />
            ) : null}

            {showConflictOperationBadge && conflictOperation && (
              <WorktreeCardConflictBadge operation={conflictOperation} />
            )}

            {cacheStartedAt != null && <CacheTimer startedAt={cacheStartedAt} ttlMs={cacheTtlMs} />}
          </div>

          {showMetaRowDetails && (
            <div className="ml-auto flex shrink-0 items-center gap-1 pr-1.5">{detailsAndPorts}</div>
          )}
        </div>
      )}
      {showBaseDivergence && baseDivergence && (
        <WorktreeCardBaseDivergence divergence={baseDivergence} tooltipEnabled={!hasHoverDetails} />
      )}
    </div>
  )
}
