import type { GitBranchCompareResult } from '../../shared/git/diff/git-diff-compare-types'
import type { RuntimeClient } from '../runtime/client'
import { RuntimeClientError } from '../runtime/connection/types'
import { getOptionalStringFlag } from '../arguments/flags'
import { getWorktreeSetTagParams } from './worktree-tag-flags'

type Flags = Map<string, string | boolean>

/**
 * `baseRef` for `worktree set`: a ref the worktree's host resolves, `null` to drop the override for the repo
 * default (`--no-base-ref`, since `null` is a valid branch name), or nothing when neither flag was passed.
 */
async function getWorktreeSetBaseRefParams(
  flags: Flags,
  client: RuntimeClient,
  worktree: string
): Promise<{ baseRef?: string | null }> {
  const baseRef = getOptionalStringFlag(flags, 'base-ref')
  const clear = flags.get('no-base-ref') === true
  if (baseRef !== undefined && clear) {
    throw new RuntimeClientError(
      'invalid_argument',
      'Choose either --base-ref or --no-base-ref, not both.'
    )
  }
  if (clear) {
    return { baseRef: null }
  }
  if (baseRef === undefined) {
    return {}
  }
  // Resolve on the worktree's own host, so SSH and paired hosts answer for their checkout.
  const compare = await client.call<GitBranchCompareResult>('git.branchCompare', {
    worktree,
    baseRef
  })
  // baseOid is null whenever the base did not resolve, including on an unborn HEAD that reports 'unborn-head'.
  if (!compare.result.summary.baseOid) {
    throw new RuntimeClientError(
      'invalid_argument',
      `Base ref "${baseRef}" does not resolve in this worktree's repository. Fetch it first or check the spelling.`
    )
  }
  return { baseRef }
}

/** Tag and base-ref params for `worktree set`; base-ref validation runs before the write. */
export async function getWorktreeSetTagAndBaseRefParams(
  flags: Flags,
  client: RuntimeClient,
  worktree: string
) {
  const baseRefParams = await getWorktreeSetBaseRefParams(flags, client, worktree)
  return { ...(await getWorktreeSetTagParams(flags, client)), ...baseRefParams }
}
