import type React from 'react'
import type { WorktreeItemRow } from '../listing/renderable-rows'
import { WORKTREE_SIDEBAR_VIRTUAL_ROW_GAP } from '../viewport/virtual-rows'
import {
  getFlushWorktreeCardActivityCenter,
  PROJECT_TREE_INDENT,
  WORKTREE_CARD_SURFACE_MARGIN
} from './indentation'

/** Draw each row's slice of the project tree without joining the card surfaces. */
export function ProjectTreeGuides({
  row,
  surfaceInset,
  contentIndent,
  newCardStyle
}: {
  row: WorktreeItemRow
  surfaceInset: number
  contentIndent: number
  newCardStyle: boolean
}): React.JSX.Element | null {
  const occurrence = row.occurrence
  const expanded = row.lineageChildCount > 0 && !row.lineageCollapsed
  if (
    !occurrence?.childGroupKey?.startsWith('project-tree:') ||
    (!occurrence.parent && !expanded)
  ) {
    return null
  }

  const activityCenter = getFlushWorktreeCardActivityCenter(contentIndent, newCardStyle)
  const left = surfaceInset - PROJECT_TREE_INDENT + activityCenter - 1
  const width = surfaceInset + WORKTREE_CARD_SURFACE_MARGIN - left
  const continuations: React.ReactNode[] = []
  for (let ancestor = occurrence.parent; ancestor?.parent; ancestor = ancestor.parent) {
    if (!ancestor.isLastChild) {
      continuations.push(
        <span
          key={ancestor.key}
          className="absolute inset-y-0 border-l-2"
          style={{ left: left - (row.depth - ancestor.depth) * PROJECT_TREE_INDENT }}
        />
      )
    }
  }

  return (
    <div
      aria-hidden="true"
      data-project-tree-guides=""
      className="pointer-events-none absolute left-0 right-0 top-0 text-worktree-sidebar-foreground opacity-50 [&>span]:border-current"
      // Include both the row's pb-0.5 and the virtualizer gap so stems meet the next row.
      style={{ bottom: `calc(-0.5 * var(--spacing) - ${WORKTREE_SIDEBAR_VIRTUAL_ROW_GAP}px)` }}
    >
      {continuations}
      {expanded && (
        <span
          className="absolute bottom-0 top-7 border-l-2"
          style={{ left: surfaceInset + activityCenter - 1 }}
        />
      )}
      {occurrence.parent && (
        <>
          {!occurrence.isLastChild && (
            <span className="absolute inset-y-0 border-l-2" style={{ left }} />
          )}
          <span
            className="absolute top-0 h-4 rounded-bl-md border-b-2 border-l-2"
            style={{ left, width }}
          />
        </>
      )}
    </div>
  )
}
