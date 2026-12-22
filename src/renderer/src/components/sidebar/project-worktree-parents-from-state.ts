import type { AppState } from '@/store/types'
import { getAllWorktreesFromState } from '@/store/selectors'
import { getProjectHostSetupProjectionFromState } from '@/store/project-host-setup-selector'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import { buildProjectWorktreeParents } from '../../../../shared/sidebar-list/project-worktree-parents'
import { readProjectBaseRefCatalog } from './project-base-ref-catalog'

/** Keep unmounted navigation on the same tree as the mounted sidebar. */
export function projectWorktreeParentsFromState(state: AppState) {
  if (state.groupBy !== 'repo') {
    return undefined
  }
  const projection = getProjectHostSetupProjectionFromState(state)
  return buildProjectWorktreeParents({
    worktrees: getAllWorktreesFromState(state),
    repos: state.repos,
    lineageById: state.worktreeLineageById,
    projectGrouping: { projects: projection.projects, projectHostSetups: projection.setups },
    defaultHostId: LOCAL_EXECUTION_HOST_ID,
    ...readProjectBaseRefCatalog()
  })
}
