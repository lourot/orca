import { View } from 'react-native'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { spacing } from '../../theme/mobile-theme'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import type { GitFlags } from './mobile-git-signals'

const dot = { width: 7, height: 7, borderRadius: 4 }

export function GitDots({ flags }: { flags: GitFlags }) {
  const colors = useMobileColors()
  const t = useMobileTranslation()
  return (
    <View style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'center' }}>
      {flags.dirty && (
        <View
          accessibilityRole="image"
          accessibilityLabel={t('components.gitDots.dirty', 'Uncommitted changes')}
          style={[dot, { backgroundColor: colors.statusAmber }]}
        />
      )}
      {flags.ahead && (
        <View
          accessibilityRole="image"
          accessibilityLabel={t('components.gitDots.ahead', 'Unpushed commits')}
          style={[dot, { backgroundColor: colors.gitAhead }]}
        />
      )}
    </View>
  )
}
