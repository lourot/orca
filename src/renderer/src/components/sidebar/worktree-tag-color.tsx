import type React from 'react'
import { Tag } from 'lucide-react'
import { useAppStore } from '@/store'
import { resolveWorktreeTagColor } from '../../../../shared/worktree/worktree-tag-colors'

/** The tag's color, the same on every workspace; pulled toward gray so tags identify without drawing the eye. */
export function useWorktreeTagColor(tag: string): string {
  const assigned = useAppStore((state) => state.settings?.worktreeTagColors)
  return `color-mix(in oklab, ${resolveWorktreeTagColor(tag, assigned)} 55%, var(--muted-foreground))`
}

/** Tag icon drawn in the tag's own color. */
export function WorktreeTagIcon({
  tag,
  className
}: {
  tag: string
  className?: string
}): React.JSX.Element {
  const color = useWorktreeTagColor(tag)
  return <Tag className={className} style={{ color }} aria-hidden />
}

/** Chip surface tinted with a tag color; mixing with the background keeps light and dark parity. */
export function worktreeTagChipStyle(color: string): React.CSSProperties {
  return {
    backgroundColor: `color-mix(in srgb, ${color} 14%, var(--background))`,
    borderColor: `color-mix(in srgb, ${color} 40%, var(--background))`
  }
}
