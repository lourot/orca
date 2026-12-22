import type { WorktreeMeta } from '../../../../shared/worktree/meta-types'
import type { RuntimeStore } from '../../construction/runtime-store-contract'
import { applyWorktreeTagChanges } from '../../../../shared/worktree/worktree-tags'
import type { ManagedWorktreeMetaUpdates } from './runtime-managed-worktree-metadata'

type MetaFieldUpdates = Omit<
  ManagedWorktreeMetaUpdates,
  'lineage' | 'tagChanges' | 'handedOverBotOwner'
>

/** Nullable clears (push target, base) become absent fields before the write. */
export function normalizeManagedMetaUpdates(
  updates: MetaFieldUpdates,
  clearPushTarget: boolean
): Partial<WorktreeMeta> {
  return {
    ...updates,
    pushTarget: clearPushTarget ? undefined : (updates.pushTarget ?? undefined),
    baseRef: updates.baseRef ?? undefined
  }
}

/** A null `baseRef` drops the worktree's own base so the repo default applies. */
export function clearNullBaseRef(
  persisted: Partial<WorktreeMeta>,
  updates: MetaFieldUpdates
): void {
  if (updates.baseRef === null) {
    persisted.baseRef = undefined
  }
}

/**
 * Applies incremental tag edits against the stored tags. Why at write time: read and write stay in
 * one synchronous step, so concurrent CLI edits cannot drop each other.
 */
export function applyTagChangesAtWrite(
  persisted: Partial<WorktreeMeta>,
  tagChanges: ManagedWorktreeMetaUpdates['tagChanges'],
  store: RuntimeStore,
  target: { id: string; hostId: Parameters<NonNullable<RuntimeStore['getWorktreeMetaForHost']>>[1] }
): void {
  if (!tagChanges || !(tagChanges.add?.length || tagChanges.remove?.length)) {
    return
  }
  const stored = store.getWorktreeMetaForHost?.(target.id, target.hostId)
  persisted.tags = applyWorktreeTagChanges(persisted.tags ?? stored?.tags, tagChanges)
}
