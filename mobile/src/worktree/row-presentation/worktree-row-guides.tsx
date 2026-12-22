import { StyleSheet, View } from 'react-native'
import { spacing } from '../../theme/mobile-theme'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import type { Worktree, WorktreeRowView } from '../workspace-list/workspace-list-types'
import { projectGroupRowIndent } from '../project-sections/project-group-indent'
import { WORKTREE_ROW_LAYOUT } from './worktree-list-row-layout'

const STROKE = 1
// Like the desktop: opaque strokes faded as a group, so crossing strokes never double up.
const GUIDE_OPACITY = 0.45
const STATUS_SLOT = 12
const INDICATOR_TOP = 6
// The unread bell sits under the status slot: column gap, bell and its margin.
const UNREAD_BELL_DROP = 4 + 10 + 2

/** Draw the tree in the row's indent gutter; every stroke is a border, so all keep one width. */
export function WorktreeRowGuides({
  row,
  view,
  compact
}: {
  row: Pick<Worktree, 'workspaceKind' | 'unread'>
  view: WorktreeRowView
  compact: boolean
}) {
  const colors = useMobileColors()
  const depth = Math.max(0, view.lineageDepth ?? 0)
  if (depth === 0 && !view.hasVisibleLineageChild) {
    return null
  }
  const { lineageStep, indicatorWidth } = WORKTREE_ROW_LAYOUT
  const columnLeft = (level: number) =>
    spacing.lg + projectGroupRowIndent(row, view) + level * lineageStep
  const rail = (level: number) => columnLeft(level) + indicatorWidth / 2 - STROKE / 2
  const dotY = (compact ? spacing.sm : spacing.md) + INDICATOR_TOP + STATUS_SLOT / 2
  const tickEnd = columnLeft(depth) + (indicatorWidth - STATUS_SLOT) / 2 - STROKE
  const stroke = { position: 'absolute', borderColor: colors.textMuted } as const
  // Reach across the hairline separator so rails join the next row's.
  const toBottom = { top: 0, bottom: -StyleSheet.hairlineWidth, borderLeftWidth: STROKE }
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: GUIDE_OPACITY }]}>
      {view.continuingAncestors?.map((level) => (
        <View key={level} style={[stroke, toBottom, { left: rail(level - 1) }]} />
      ))}
      {depth > 0 && !view.isLastLineageChild && (
        <>
          <View style={[stroke, toBottom, { left: rail(depth - 1) }]} />
          <View
            style={[
              stroke,
              {
                top: dotY - STROKE / 2,
                left: rail(depth - 1),
                width: tickEnd - rail(depth - 1),
                borderTopWidth: STROKE
              }
            ]}
          />
        </>
      )}
      {depth > 0 && view.isLastLineageChild && (
        <View
          style={[
            stroke,
            {
              top: 0,
              left: rail(depth - 1),
              width: tickEnd - rail(depth - 1),
              height: dotY + STROKE / 2,
              borderLeftWidth: STROKE,
              borderBottomWidth: STROKE,
              borderBottomLeftRadius: spacing.xsm
            }
          ]}
        />
      )}
      {view.hasVisibleLineageChild && (
        <View
          style={[
            stroke,
            toBottom,
            {
              top: dotY + STATUS_SLOT / 2 + STROKE + (row.unread ? UNREAD_BELL_DROP : 0),
              left: rail(depth)
            }
          ]}
        />
      )}
    </View>
  )
}
