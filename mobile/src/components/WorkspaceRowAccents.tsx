import type { Section } from '../worktree/workspace-list-types'
import { StyleSheet, View } from 'react-native'
import { colors, spacing } from '../theme/mobile-theme'
import { WORKTREE_ROW_LAYOUT } from './worktree-list-row-layout'

const statusTokens = new Map<string, keyof typeof colors>([
  ['blue', 'accentBlue'],
  ['sky', 'accentBlue'],
  ['zinc', 'textSecondary'],
  ['violet', 'statusPurple'],
  ['amber', 'statusAmber'],
  ['emerald', 'statusGreen'],
  ['rose', 'statusRed'],
  ['conductor-done', 'statusGreen'],
  ['conductor-review', 'statusPurple'],
  ['conductor-progress', 'statusAmber']
])
export function WorkflowMark({ color }: { color?: string }) {
  const token = statusTokens.get(color ?? '') ?? 'textMuted'
  return (
    <View
      style={{
        width: 8,
        height: 8,
        borderRadius: 2,
        transform: [{ rotate: '45deg' }],
        backgroundColor: colors[token]
      }}
    />
  )
}

export function WorkspaceTint({ tag }: { tag: string }) {
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: tag + '14', borderLeftColor: tag, borderLeftWidth: 3 }
      ]}
    />
  )
}

/** Draw in the gutter outside each card so selection and tag color never cover the tree. */
export function WorkspaceGuides({
  depth,
  indent,
  compact,
  last,
  ancestors,
  expanded,
  unread
}: {
  depth: number
  indent: number
  compact?: boolean
  last?: boolean
  ancestors?: readonly number[]
  expanded: boolean
  unread: boolean
}) {
  const { lineageStep, indicatorWidth, accentWidth } = WORKTREE_ROW_LAYOUT
  const center = spacing.md + accentWidth + indicatorWidth / 2
  const y = spacing.xs + accentWidth + (compact ? spacing.sm : spacing.md) + 10
  const trunk = {
    position: 'absolute',
    width: 2,
    backgroundColor: colors.textMuted,
    bottom: 0,
    top: 0
  } as const
  const left = indent - lineageStep + center - 1
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {ancestors?.map((level) => (
        <View key={level} style={[trunk, { left: left - (depth - level) * lineageStep }]} />
      ))}
      {depth > 0 && (
        <>
          {!last && <View style={[trunk, { left }]} />}
          <View
            style={{
              position: 'absolute',
              top: 0,
              left,
              height: y + 1,
              width: lineageStep - center + 1,
              borderLeftWidth: 2,
              borderBottomWidth: 2,
              borderBottomLeftRadius: spacing.sm,
              borderColor: colors.textMuted
            }}
          />
        </>
      )}
      {expanded && depth < 3 && (
        <View
          style={[
            trunk,
            { left: indent + center - 1, top: y + (unread ? spacing.xl : spacing.sm) }
          ]}
        />
      )}
    </View>
  )
}

/** Derive trunks and disclosure counts from the visible occurrences after filtering. */
export function withWorkspaceGuides(sections: Section[]): Section[] {
  return sections.map((section) => {
    const data = section.data.map(({ row, view }) => ({ row, view: { ...view } }))
    const path: number[] = []
    const previous = new Map<number, number>()
    for (const [index, item] of data.entries()) {
      const depth = item.view.lineageDepth ?? 0
      path.length = Math.min(path.length, depth)
      const parent = path[depth - 1]
      if (parent !== undefined) {
        const sibling = previous.get(parent)
        if (sibling !== undefined) {
          data[sibling]!.view.isLastLineageChild = false
        }
        previous.set(parent, index)
        item.view.isLastLineageChild = true
        const parentView = data[parent]!.view
        parentView.lineageChildCount = (parentView.lineageChildCount ?? 0) + 1
      }
      if (!item.view.lineageCollapsed) {
        item.view.lineageChildCount = 0
      }
      path.push(index)
    }
    const continuing: number[] = []
    for (const { view } of data) {
      const depth = view.lineageDepth ?? 0
      while (continuing.length && continuing[continuing.length - 1]! >= depth) {
        continuing.pop()
      }
      view.continuingAncestors = continuing.filter((level) => level < 3)
      if (depth > 0 && !view.isLastLineageChild) {
        continuing.push(depth)
      }
    }
    return { ...section, data }
  })
}
