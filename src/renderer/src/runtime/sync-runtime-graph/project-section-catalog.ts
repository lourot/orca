import {
  buildMobileProjectSectionCatalog,
  type MobileDisplayParent,
  type MobileGitSignal,
  type MobileProjectSectionCatalog
} from '../../../../shared/sidebar-list/catalog/mobile-project-sections-contract'
import type { ProjectHostSetupProjection } from '../../../../shared/project/host-setup/project-host-setup-projection'
import { getProjectHostSetupProjectionFromState } from '@/store/projects/project-host-setup-selector'
import type { AppState } from '@/store/types'

type CatalogSource = {
  repos: AppState['repos']
  projection: ProjectHostSetupProjection
  projectOrderBy: AppState['projectOrderBy']
  projectGroups: AppState['projectGroups']
  displayParents: MobileDisplayParent[] | undefined
  localGitSignals: MobileGitSignal[]
  catalog: MobileProjectSectionCatalog
}

let localGitSignals: MobileGitSignal[] = []

/** Publish count and target changes even when both dots stay the same. */
export function updateMobileGitSignals(next: MobileGitSignal[]): boolean {
  if (
    next.length === localGitSignals.length &&
    next.every((signal, index) => {
      const old = localGitSignals[index]
      return (
        old?.worktreeId === signal.worktreeId &&
        old.instanceId === signal.instanceId &&
        old.repoId === signal.repoId &&
        old.dirty === signal.dirty &&
        old.ahead === signal.ahead &&
        old.comparison?.kind === signal.comparison?.kind &&
        old.comparison?.target === signal.comparison?.target &&
        old.comparison?.ahead === signal.comparison?.ahead &&
        old.comparison?.behind === signal.comparison?.behind
      )
    })
  ) {
    return false
  }
  localGitSignals = next
  return true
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
    cached.localGitSignals === localGitSignals &&
    cached.displayParents === displayParents &&
    cached.repos === state.repos &&
    cached.projection === projection &&
    cached.projectOrderBy === state.projectOrderBy &&
    cached.projectGroups === state.projectGroups
  ) {
    return cached.catalog
  }
  const catalog = buildMobileProjectSectionCatalog(
    state.repos,
    projection,
    state.projectOrderBy,
    state.projectGroups
  )
  if (displayParents) {
    catalog.displayParents = displayParents
  }
  if (localGitSignals.length) {
    catalog.localGitSignals = localGitSignals
  }
  cachedCatalogSource = {
    localGitSignals,
    displayParents,
    repos: state.repos,
    projection,
    projectOrderBy: state.projectOrderBy,
    projectGroups: state.projectGroups,
    catalog
  }
  return catalog
}
