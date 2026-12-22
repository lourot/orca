import {
  buildMobileProjectSectionCatalog,
  type MobileDisplayParent,
  type MobileProjectSectionCatalog
} from '../../../../shared/sidebar-list/catalog/mobile-project-sections-contract'
import type { ProjectHostSetupProjection } from '../../../../shared/project/host-setup/project-host-setup-projection'
import { getProjectHostSetupProjectionFromState } from '@/store/projects/project-host-setup-selector'
import type { AppState } from '@/store/types'

type CatalogSource = {
  repos: AppState['repos']
  projection: ProjectHostSetupProjection
  projectOrderBy: AppState['projectOrderBy']
  displayParents: MobileDisplayParent[] | undefined
  catalog: MobileProjectSectionCatalog
}

let displayParents: MobileDisplayParent[] | undefined

/** Publish only changes to the tree, not every terminal or worktree activity update. */
export function updateMobileDisplayParents(next: MobileDisplayParent[] | undefined): boolean {
  if (
    next === displayParents ||
    (next &&
      next.length === displayParents?.length &&
      next.every((edge, index) => {
        const old = displayParents?.[index]
        return (
          edge.child === old?.child &&
          edge.parent === old.parent &&
          edge.childInstance === old.childInstance &&
          edge.parentInstance === old.parentInstance
        )
      }))
  ) {
    return false
  }
  displayParents = next
  return true
}

let cachedCatalogSource: CatalogSource | null = null

/** What the sidebar groups Project headers by: state.repos in its order, the selector's projection and project groups. */
export function getProjectSectionCatalogFromState(
  state: Pick<
    AppState,
    'repos' | 'projects' | 'projectHostSetups' | 'projectOrderBy' | 'projectGroups'
  >
): MobileProjectSectionCatalog | null {
  // Why: graph publication must not fail on a store slice that holds no repo catalog.
  if (!Array.isArray(state.repos)) {
    return null
  }
  const projection = getProjectHostSetupProjectionFromState(state)
  const cached = cachedCatalogSource
  if (
    cached &&
    cached.displayParents === displayParents &&
    cached.repos === state.repos &&
    cached.projection === projection &&
    cached.projectOrderBy === state.projectOrderBy &&
    cached.projectGroups === state.projectGroups
  ) {
    return cached.catalog
  }
  const catalog = buildMobileProjectSectionCatalog(state.repos, projection, state.projectOrderBy)
  if (displayParents) {
    catalog.displayParents = displayParents
  }
  cachedCatalogSource = {
    displayParents,
    repos: state.repos,
    projection,
    projectOrderBy: state.projectOrderBy,
    projectGroups: state.projectGroups,
    catalog
  }
  return catalog
}
