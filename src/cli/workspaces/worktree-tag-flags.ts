import { normalizeWorktreeTags } from '../../shared/worktree/worktree-tags'
import { WORKTREE_TAGS_RUNTIME_CAPABILITY } from '../../shared/remote-runtime/protocol/worktree-runtime-capabilities'
import type { RuntimeStatus } from '../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type { RuntimeClient } from '../runtime/client'
import { RuntimeClientError } from '../runtime/connection/types'
import { getRepeatedStringFlag, rejectValuelessFlag } from '../arguments/flags'

type Flags = Map<string, string | boolean>

export type WorktreeSetTagParams = { tags?: string[]; addTags?: string[]; removeTags?: string[] }

/** `--tags` replaces the set (`null` or `""` clears it); `--tag`/`--untag` edit it on the host. */
export function parseWorktreeTagFlags(flags: Flags): WorktreeSetTagParams {
  const replacement = flags.get('tags')
  rejectValuelessFlag(replacement, 'tags')
  rejectValuelessFlag(flags.get('tag'), 'tag')
  rejectValuelessFlag(flags.get('untag'), 'untag')
  const addTags = normalizeWorktreeTags(getRepeatedStringFlag(flags, 'tag'))
  const removeTags = normalizeWorktreeTags(getRepeatedStringFlag(flags, 'untag'))
  return {
    ...(typeof replacement === 'string'
      ? { tags: replacement.trim() === 'null' ? [] : normalizeWorktreeTags(replacement.split(',')) }
      : {}),
    ...(addTags.length > 0 ? { addTags } : {}),
    ...(removeTags.length > 0 ? { removeTags } : {})
  }
}

async function assertWorktreeTagsSupported(client: RuntimeClient): Promise<void> {
  // Why: an older host strips tag fields from worktree.set and worktree.create and still reports success.
  const status = await client.call<RuntimeStatus>('status.get')
  if (!status.result.capabilities?.includes(WORKTREE_TAGS_RUNTIME_CAPABILITY)) {
    throw new RuntimeClientError(
      'incompatible_runtime',
      'This Orca host does not support workspace tags. Nothing was changed; update Orca on the execution host.'
    )
  }
}

/** Tag params for `worktree set`, or undefined when no tag flag was passed. */
export async function getWorktreeSetTagParams(
  flags: Flags,
  client: RuntimeClient
): Promise<WorktreeSetTagParams | undefined> {
  if (!flags.has('tag') && !flags.has('untag') && !flags.has('tags')) {
    return undefined
  }
  const params = parseWorktreeTagFlags(flags)
  await assertWorktreeTagsSupported(client)
  return params
}

/** The `--tag` list for `worktree create`, or undefined when none was passed. */
export async function getWorktreeCreateTags(
  flags: Flags,
  client: RuntimeClient
): Promise<string[] | undefined> {
  if (!flags.has('tag')) {
    return undefined
  }
  rejectValuelessFlag(flags.get('tag'), 'tag')
  const tags = normalizeWorktreeTags(getRepeatedStringFlag(flags, 'tag'))
  if (tags.length === 0) {
    return undefined
  }
  await assertWorktreeTagsSupported(client)
  return tags
}
