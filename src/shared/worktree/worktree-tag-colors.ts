import { normalizeHexColor } from '../hex-color'
import { REPO_COLORS } from '../repository/appearance/repo-badge-color'
import { worktreeTagKey } from './worktree-tags'

const [, red, orange, yellow, green, teal, purple, pink, , darkBlue, brown] = REPO_COLORS

/** The project colors minus gray and white, ordered so the first tags differ most. */
export const WORKTREE_TAG_COLORS: readonly string[] = [
  purple,
  green,
  orange,
  pink,
  teal,
  yellow,
  red,
  darkBlue,
  brown
]

/** Tag key -> hex color, as saved in settings. */
export type WorktreeTagColorMap = Readonly<Record<string, string>>

export type WorktreeTagColorSettings = {
  /** Workspace tag key -> hex color, assigned once the first time Orca shows the tag. */
  worktreeTagColors?: Record<string, string>
}

/**
 * Colors for the tags not in `assigned` yet: each takes the palette color used least so far,
 * so tags share a color only once every color is taken. Returns only the new entries.
 */
export function assignWorktreeTagColors(
  tags: readonly string[],
  assigned: WorktreeTagColorMap
): Record<string, string> {
  const usage = new Map(WORKTREE_TAG_COLORS.map((color) => [color, 0]))
  for (const color of Object.values(assigned)) {
    const count = usage.get(color)
    if (count !== undefined) {
      usage.set(color, count + 1)
    }
  }
  const added: Record<string, string> = {}
  for (const tag of tags) {
    const key = worktreeTagKey(tag)
    if (!key || Object.hasOwn(assigned, key) || Object.hasOwn(added, key)) {
      continue
    }
    let color = WORKTREE_TAG_COLORS[0]
    for (const candidate of WORKTREE_TAG_COLORS) {
      if ((usage.get(candidate) ?? 0) < (usage.get(color) ?? 0)) {
        color = candidate
      }
    }
    added[key] = color
    usage.set(color, (usage.get(color) ?? 0) + 1)
  }
  return added
}

/** A tag's color: its saved one, else a stable pick from its name until one is saved. */
export function resolveWorktreeTagColor(
  tag: string,
  assigned: WorktreeTagColorMap | undefined
): string {
  const key = worktreeTagKey(tag)
  const saved = assigned && Object.hasOwn(assigned, key) ? normalizeHexColor(assigned[key]) : null
  if (saved) {
    return saved
  }
  let hash = 0
  for (const char of key) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  }
  return WORKTREE_TAG_COLORS[hash % WORKTREE_TAG_COLORS.length]
}
