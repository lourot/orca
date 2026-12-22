import React from 'react'
import { Cloud, CornerDownRight } from 'lucide-react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { WorktreeBaseDivergence } from '../../worktree-list/listing/use-worktree-base-divergence'
import {
  formatAheadOfTitle,
  formatBehindOfTitle,
  formatSourceControlRefLabel
} from '../../../right-sidebar/source-control/panel/branch-context-stats'
import { translate } from '@/i18n/i18n'
import type { VisibleUpstreamDivergence } from './worktree-card-upstream-divergence'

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

// Why a softened git-graph ref blue: green/red mean line totals in Source Control, yellow is the base
// line, and the full blue outshone that yellow in the dark theme.
export function WorktreeCardUpstreamDivergence({
  divergence,
  tooltipEnabled
}: {
  divergence: VisibleUpstreamDivergence
  tooltipEnabled: boolean
}): React.JSX.Element {
  const { ahead, behind, upstreamLabel, behindCommitsArePatchEquivalent } = divergence
  const description = [
    behind > 0 ? formatBehindOfTitle(behind, upstreamLabel) : null,
    ahead > 0 ? formatAheadOfTitle(ahead, upstreamLabel) : null
  ]
    .filter(Boolean)
    .join(', ')
  const details = [
    translate(
      'auto.components.sidebar.WorktreeCardMeta.upstreamAsOfLastFetch',
      'As of the last fetch.'
    ),
    behindCommitsArePatchEquivalent
      ? translate(
          'auto.components.sidebar.WorktreeCardMeta.upstreamRebased',
          'The remote commits were rebased locally; force-push to replace them.'
        )
      : null
  ]
    .filter(Boolean)
    .join(' ')
  const counts = (
    <span
      className="flex min-w-0 items-center gap-1 pl-1 font-mono text-2xs font-bold leading-none text-[color:color-mix(in_srgb,var(--git-graph-ref)_70%,var(--muted-foreground))] tabular-nums"
      data-worktree-card-upstream-divergence=""
    >
      <Cloud className="size-3 shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate font-normal opacity-80" data-worktree-card-upstream-ref="">
        {upstreamLabel}
      </span>
      <span className="shrink-0" aria-hidden="true">
        {[behind > 0 ? `↓${behind}` : null, ahead > 0 ? `↑${ahead}` : null]
          .filter(Boolean)
          .join(' ')}
      </span>
      <span className="sr-only">{`${description}. ${details}`}</span>
    </span>
  )
  if (!tooltipEnabled) {
    return counts
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{counts}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={8}>
        <div>{description}</div>
        <div className="opacity-80">{details}</div>
      </TooltipContent>
    </Tooltip>
  )
}
