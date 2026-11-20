import { normalizeWorktreeTags, worktreeTagKey } from './worktree-tags'

/** Tag Orca puts on every workspace an automation runs in. */
export const AUTOMATION_WORKTREE_TAG = 'automation'

const AUTOMATION_TAG_KEY = worktreeTagKey(AUTOMATION_WORKTREE_TAG)

/** Tags a new worktree takes from its project's primary checkout. */
export function inheritableWorktreeTags(primaryTags: readonly string[] | undefined): string[] {
  // Why: an automation running in the primary must not mark every new worktree as automated.
  return normalizeWorktreeTags(primaryTags ?? []).filter(
    (tag) => worktreeTagKey(tag) !== AUTOMATION_TAG_KEY
  )
}

/** A created worktree's tags: the primary's inheritable ones plus the ones the request names. */
export function withInheritedWorktreeTags(
  primaryTags: readonly string[] | undefined,
  requestTags: readonly string[] | undefined
): string[] {
  return normalizeWorktreeTags([...inheritableWorktreeTags(primaryTags), ...(requestTags ?? [])])
}

/** Moves from one inherited set to another: drops tags only the old set had, adds tags only the new one has. */
export function swapInheritedWorktreeTags(
  current: readonly string[],
  previousInherited: readonly string[],
  nextInherited: readonly string[]
): string[] {
  const previousKeys = new Set(previousInherited.map(worktreeTagKey))
  const nextKeys = new Set(nextInherited.map(worktreeTagKey))
  // Why only the differences: a tag in both sets that the user removed stays removed.
  return normalizeWorktreeTags([
    ...current.filter((tag) => {
      const key = worktreeTagKey(tag)
      return !previousKeys.has(key) || nextKeys.has(key)
    }),
    ...nextInherited.filter((tag) => !previousKeys.has(worktreeTagKey(tag)))
  ])
}
