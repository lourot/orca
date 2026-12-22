import type { Repo } from '../shared/repository/repo-types'
import { getRepoMainWorktreeId } from '../shared/worktree/id'
import { withInheritedWorktreeTags } from '../shared/worktree/worktree-tag-inheritance'
import {
  readWorktreeMetaForRepo,
  type HostQualifiedWorktreeMetaStore
} from './persistence/host-qualified-worktree-meta'

/** Tags for a new worktree in `repo`: its primary checkout's inheritable tags plus `requestTags`. */
export function resolveCreatedWorktreeTags(
  store: Pick<HostQualifiedWorktreeMetaStore, 'getWorktreeMetaForHost'>,
  repo: Pick<
    Repo,
    'id' | 'path' | 'connectionId' | 'executionHostId' | 'kind' | 'folderUpgradeGitRootPath'
  >,
  requestTags: readonly string[] | undefined
): { tags: string[] } | Record<string, never> {
  const primaryTags = readWorktreeMetaForRepo(store, getRepoMainWorktreeId(repo), repo)?.tags
  const tags = withInheritedWorktreeTags(primaryTags, requestTags)
  return tags.length > 0 ? { tags } : {}
}
