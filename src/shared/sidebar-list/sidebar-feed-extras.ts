import type {
  ImportedWorktreesCardCandidate,
  NewExternalWorktreesInboxCandidate
} from './row-types'
import type { Worktree } from '../worktree/types'

/** What a reader adds over the inputs: the desktop window's transient reveals and cards, and either side's Bots listing. */
export type SidebarFeedWindowExtras = {
  /** Sidebar quick filters (activity, typed query); they run before lineage ancestors are added. */
  matchesQuickFilter?: (worktree: Worktree) => boolean
  /** Display parents of project-grouped trees. */
  projectParents?: ReadonlyMap<string, Worktree>
  forcedVisibleWorktreeIds?: readonly string[]
  /** Host identities a Bots section lists instead of their project; see withoutBotListedWorktrees. */
  botListedWorktreeIdentities?: ReadonlySet<string>
  importedWorktreesByRepo?: ReadonlyMap<string, ImportedWorktreesCardCandidate>
  newExternalWorktreesInboxByRepo?: ReadonlyMap<string, NewExternalWorktreesInboxCandidate>
}
