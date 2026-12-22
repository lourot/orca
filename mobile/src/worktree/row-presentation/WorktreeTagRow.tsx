import { Tag } from 'lucide-react-native'
import { Text, View } from 'react-native'
import {
  resolveWorktreeTagColor,
  type WorktreeTagColorMap
} from '../../../../src/shared/worktree/worktree-tag-colors'
import { useThemedStyles } from '../../theme/themed-styles'
import { worktreeListRowStylesSheet } from './worktree-list-row-styles'

/** The desktop's workspace tags under the title, in its saved tag colors. */
export function WorktreeTagRow({
  tags,
  tagColors
}: {
  tags: readonly string[]
  tagColors: WorktreeTagColorMap | null | undefined
}) {
  const styles = useThemedStyles(worktreeListRowStylesSheet)
  return (
    <View style={styles.tagRow}>
      {tags.map((label) => {
        const color = resolveWorktreeTagColor(label, tagColors ?? undefined)
        return (
          <View
            key={label}
            style={[styles.childBadge, styles.tagChip, { backgroundColor: color + '20' }]}
          >
            <Tag size={11} color={color} />
            <Text style={styles.tagText} numberOfLines={1} accessibilityLabel={label}>
              {label}
            </Text>
          </View>
        )
      })}
    </View>
  )
}
