import type { Worktree } from '../../../../../shared/worktree/types'
import { useAppStore } from '@/store/index'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import {
  isAutomationGeneratedWorkspace,
  isCliCreatedWorkspace,
  isDetachedHeadWorkspace
} from '../../../../../shared/worktree/visibility/workspace-kinds'
import { revealRepoInProjectFilter } from '@/components/sidebar/worktree-list/controls/project-filter-reveal'
import { revealWorktreeInTagFilter } from '@/components/sidebar/tag-filter-reveal'
import { revealWorktreeInProjectQuery } from '@/components/sidebar/project-query-reveal'
import { revealWorktreeInColoredProjectFilter } from '@/components/sidebar/colored-project-filter'

/** Lifts the workspace-list filters hiding an activated worktree; its reveal needs the card rendered, else it silently no-ops. */
export function liftSidebarFiltersHidingWorktree(wt: Worktree): void {
  const state = useAppStore.getState()
  revealRepoInProjectFilter(state, wt.repoId)
  revealWorktreeInTagFilter(state, wt)
  revealWorktreeInProjectQuery(state, wt)
  revealWorktreeInColoredProjectFilter(state, wt)
  if (state.hideAutomationGeneratedWorkspaces && isAutomationGeneratedWorkspace(wt)) {
    state.setHideAutomationGeneratedWorkspaces(false)
  }
  if (state.hideCliCreatedWorkspaces && isCliCreatedWorkspace(wt)) {
    state.setHideCliCreatedWorkspaces(false)
  }
  if (state.hideDetachedHeadWorkspaces && isDetachedHeadWorkspace(wt)) {
    state.setHideDetachedHeadWorkspaces(false)
  }
}
