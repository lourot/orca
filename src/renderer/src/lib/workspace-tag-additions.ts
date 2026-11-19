import { enqueueTagWrite } from '@/components/sidebar/workspace-tag-writes'
import type { Worktree } from '../../../shared/worktree/types'
import { normalizeWorktreeTags, worktreeTagKey } from '../../../shared/worktree/worktree-tags'

/**
 * Adds tags to a workspace Orca just created or used, keeping its other tags; never removes any.
 * Quiet writes log failures instead of toasting.
 */
export function addWorkspaceTags(
  worktree: Worktree,
  tags: readonly string[],
  options: { quiet?: boolean } = {}
): Promise<void> {
  if (tags.length === 0) {
    return Promise.resolve()
  }
  return enqueueTagWrite((workspaces) => {
    const current = workspaces.find((candidate) => candidate.id === worktree.id) ?? worktree
    const currentTags = normalizeWorktreeTags(current.tags)
    const next = normalizeWorktreeTags([...currentTags, ...tags])
    const presentKeys = new Set(currentTags.map(worktreeTagKey))
    const adds = next.some((tag) => !presentKeys.has(worktreeTagKey(tag)))
    return { updates: adds ? [{ workspace: current, tags: next }] : [] }
  }, options).catch((error: unknown) => {
    console.warn(`Could not add tags to workspace ${worktree.id}:`, error)
  })
}
