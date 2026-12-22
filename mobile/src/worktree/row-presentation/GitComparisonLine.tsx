import { Cloud, CornerDownRight } from 'lucide-react-native'
import { Text, View } from 'react-native'
import type { MobileGitComparison } from '../../../../src/shared/sidebar-list/catalog/mobile-project-sections-contract'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { spacing, typography } from '../../theme/mobile-theme'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

export function GitComparisonLine({ comparison }: { comparison: MobileGitComparison }) {
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const { kind, target, ahead, behind } = comparison
  const Icon = kind === 'remote' ? Cloud : CornerDownRight
  const color = kind === 'remote' ? colors.gitAhead : colors.gitBaseText
  const text = { color, fontSize: 12, fontFamily: typography.monoFamily }
  const counts = [behind ? `↓${behind}` : '', ahead ? `↑${ahead}` : ''].filter(Boolean).join(' ')
  const description = t('sourceControl.state.syncStatus', '{{ahead}} ahead, {{behind}} behind', {
    ahead,
    behind
  })
  return (
    <View
      accessible
      accessibilityLabel={`${target}, ${description}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs }}
    >
      <Icon size={12} color={color} style={{ flexShrink: 0 }} />
      <Text style={[text, { flexShrink: 1 }]} numberOfLines={1} ellipsizeMode="middle">
        {target}
      </Text>
      <Text style={[text, { flexShrink: 0, fontWeight: '700' }]} numberOfLines={1}>
        {counts}
      </Text>
    </View>
  )
}
