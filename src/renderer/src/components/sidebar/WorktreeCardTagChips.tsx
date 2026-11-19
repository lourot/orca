import React from 'react'
import { Tag } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { translate } from '@/i18n/i18n'
import { useWorktreeTagColor, worktreeTagChipStyle } from './worktree-tag-color'

function TagChip({ tag }: { tag: string }): React.JSX.Element {
  const color = useWorktreeTagColor(tag)
  return (
    <Badge
      variant="hostContext"
      className="max-w-[7rem]"
      style={worktreeTagChipStyle(color)}
      title={tag}
    >
      <Tag style={{ color }} />
      <span className="truncate">{tag}</span>
    </Badge>
  )
}

/** The workspace's tags as chips in their own colors; wraps rather than truncating the set. */
export function WorktreeCardTagChips({ tags }: { tags: readonly string[] }): React.JSX.Element {
  return (
    <div
      className="flex min-w-0 flex-wrap gap-1"
      aria-label={translate('auto.components.sidebar.WorktreeCardTagChips.label', 'Tags')}
    >
      {tags.map((tag) => (
        <TagChip key={tag} tag={tag} />
      ))}
    </div>
  )
}
