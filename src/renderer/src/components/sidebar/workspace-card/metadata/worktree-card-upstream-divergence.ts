import type { GitUpstreamStatus } from '../../../../../../shared/git/status/git-status-types'
import type { WorktreeBaseDivergence } from '../../worktree-list/listing/use-worktree-base-divergence'
import { formatSourceControlRefLabel } from '../../../right-sidebar/source-control/panel/branch-context-stats'

export type VisibleUpstreamDivergence = {
  upstreamLabel: string
  ahead: number
  behind: number
  behindCommitsArePatchEquivalent: boolean
}

/** The remote line's content, or null when it would say nothing new: folder workspaces, no
 *  upstream, level with it, or the same ref and counts the base line already shows. */
export function getVisibleUpstreamDivergence(args: {
  isFolder: boolean
  upstreamStatus: GitUpstreamStatus | undefined
  baseDivergence: WorktreeBaseDivergence | undefined
}): VisibleUpstreamDivergence | null {
  const { isFolder, upstreamStatus, baseDivergence } = args
  if (isFolder || !upstreamStatus?.hasUpstream || !upstreamStatus.upstreamName) {
    return null
  }
  const { ahead, behind } = upstreamStatus
  if (ahead === 0 && behind === 0) {
    return null
  }
  const upstreamLabel = formatSourceControlRefLabel(upstreamStatus.upstreamName)
  if (
    baseDivergence &&
    formatSourceControlRefLabel(baseDivergence.baseRef) === upstreamLabel &&
    baseDivergence.ahead === ahead &&
    baseDivergence.behind === behind
  ) {
    return null
  }
  return {
    upstreamLabel,
    ahead,
    behind,
    behindCommitsArePatchEquivalent: upstreamStatus.behindCommitsArePatchEquivalent === true
  }
}
