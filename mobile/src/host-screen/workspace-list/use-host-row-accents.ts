import { useMemo } from 'react'
import { isRepoOnCatalogHost } from '../../../../src/shared/execution-host/execution-host'
import { indexMobileGitSignals } from '../../worktree/row-presentation/mobile-git-signals'
import { getWorktreeRowIdentity } from '../../worktree/row-presentation/worktree-host-row-identity'
import type { WorktreeRowAccentProps } from '../../worktree/row-presentation/worktree-row-accents'
import type { Section, Worktree } from '../../worktree/workspace-list/workspace-list-types'
import type { HostScreenController } from '../use-host-screen-controller'

/** The desktop's Git dots, tags and workflow dots for the list's rows and project headers. */
export function useHostRowAccents(controller: HostScreenController) {
  const { state, connState, displayWorktrees } = controller
  const live = connState === 'connected'
  // A stale sweep would show dots the desktop already cleared, so only a live read lights them.
  const signals = live ? state.servedProjectSections?.localGitSignals : undefined
  const git = useMemo(
    () => indexMobileGitSignals(signals, displayWorktrees, state.repoHostIdByRepoId),
    [signals, displayWorktrees, state.repoHostIdByRepoId]
  )
  const { worktreeCardProperties, compactWorktreeCards, workspaceStatuses, worktreeTagColors } =
    state.view
  const tagColors = worktreeCardProperties.includes('tags') ? worktreeTagColors : null
  return useMemo(
    () => ({
      rowProps: (row: Worktree): WorktreeRowAccentProps => ({
        git: git.rows.get(getWorktreeRowIdentity(row)),
        tagColors,
        compact: compactWorktreeCards,
        workflows: workspaceStatuses
      }),
      projectGit: (section: Section, groupByRepo: boolean) =>
        groupByRepo && section.repo && isRepoOnCatalogHost(section.repo)
          ? git.projects.get(section.repo.id)
          : undefined
    }),
    [git, tagColors, compactWorktreeCards, workspaceStatuses]
  )
}
