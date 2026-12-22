import { View } from 'react-native'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { colors, spacing } from '../theme/mobile-theme'
import { useMobileColorScheme } from '../theme/use-mobile-color-scheme'
import type { GitFlags } from '../worktree/mobile-git-signals'

const dot = { width: 7, height: 7, borderRadius: 4 }

export function GitDots({ flags }: { flags: GitFlags }) {
  useMobileColorScheme()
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
