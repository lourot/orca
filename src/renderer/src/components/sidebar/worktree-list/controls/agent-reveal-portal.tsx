import { createPortal } from 'react-dom'
import type { HostSectionRow } from '../../../../../../shared/sidebar-list/hosts/host-section-rows'
import type { WorktreeGroupBy } from '../../../../../../shared/sidebar-list/row-types'
import { RevealAgentsButton } from './RevealAgentsButton'

/** The Reveal all agents button, portaled into the header slot; project grouping only. */
export function agentRevealPortal(
  target: HTMLElement | null | undefined,
  groupBy: WorktreeGroupBy,
  visibleRows: readonly HostSectionRow[]
): React.ReactPortal | null {
  return target && groupBy === 'repo'
    ? createPortal(<RevealAgentsButton visibleRows={visibleRows} />, target)
    : null
}
