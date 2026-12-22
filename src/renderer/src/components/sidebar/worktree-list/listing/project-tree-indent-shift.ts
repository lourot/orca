import type { RenderRow } from './render-row'
import { PROJECT_TREE_INDENT } from '../rows/indentation'

/**
 * How far a project-tree child moves right of upstream's lineage step, so its card starts
 * PROJECT_TREE_INDENT past its parent's. Lineage children (pinned section) keep upstream's step.
 */
export function projectTreeIndentShift(
  row: RenderRow,
  parentLeft: number,
  lineageLeft: number
): number {
  return row.type === 'item' && row.occurrence?.childGroupKey?.startsWith('project-tree:')
    ? Math.max(0, parentLeft + PROJECT_TREE_INDENT - lineageLeft)
    : 0
}
