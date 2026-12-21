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
export function WorkflowDot({ color }: { color?: string }) {
  const token = statusTokens.get(color ?? '') ?? 'textMuted'
  return <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors[token] }} />
}

export function WorkspaceRowAccents({
  tag,
  indent,
  compact,
  last
}: {
  tag: string | null
  indent: number
  compact?: boolean
  last?: boolean
}) {
  return (
    <>
      {' '}
      {tag && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: tag + '14', borderLeftColor: tag, borderLeftWidth: 3 }
          ]}
        />
      )}
      {last !== undefined && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: spacing.lg + indent - WORKTREE_ROW_LAYOUT.lineageStep,
            top: 0,
            bottom: 0
          }}
        >
          <View
            style={{
              height: compact ? 18 : 22,
              width: 12,
              borderLeftWidth: 1,
              borderBottomWidth: 1,
              borderBottomLeftRadius: last ? 6 : 0,
              borderColor: colors.textMuted
            }}
          />
          {!last && <View style={{ flex: 1, borderLeftWidth: 1, borderColor: colors.textMuted }} />}
        </View>
      )}
    </>
  )
}
