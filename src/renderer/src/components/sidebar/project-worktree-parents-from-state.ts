import type { AppState } from '@/store/types'
import { getIndexedAllWorktrees } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { getProjectHostSetupProjectionFromState } from '@/store/projects/project-host-setup-selector'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { buildProjectWorktreeParents } from '../../../../shared/sidebar-list/project-worktree-parents'
import { readProjectBaseRefCatalog } from './project-base-ref-catalog'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import {
  getRenderedLineageChipKeys,
  resolveChildWorkspacesToggleGroupKey
} from './workspace-card/identity/child-workspaces-toggle-target'

/** Keep unmounted navigation on the same tree as the mounted sidebar. */
export function projectWorktreeParentsFromState(state: AppState) {
  if (state.groupBy !== 'repo') {
    return undefined
  }
  const projection = getProjectHostSetupProjectionFromState(state)
  return buildProjectWorktreeParents({
    worktrees: getIndexedAllWorktrees(selectWorktreesByRepo(state)),
    repos: state.repos,
    lineageById: state.worktreeLineageById,
    projectGrouping: { projects: projection.projects, projectHostSetups: projection.setups },
    defaultHostId: LOCAL_EXECUTION_HOST_ID,
    ...readProjectBaseRefCatalog()
  })
}

/** The child-workspaces toggle target for the rendered sidebar, counting project display parents. */
export function resolveRenderedChildWorkspacesToggleGroupKey(state: AppState): string | null {
  return resolveChildWorkspacesToggleGroupKey(
    state,
    getRenderedLineageChipKeys(state, readRuntimeStatuses()),
    undefined,
    projectWorktreeParentsFromState(state)
  )
}
