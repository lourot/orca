import { defineFixture } from '../../component-fixtures/component-fixture'
import SidebarProjectQueryField from './SidebarProjectQueryField'

/** Exercise the quick filters at normal and narrow sidebar widths. */
function queryFixture(width: number, enabled: boolean, query = '') {
  return defineFixture({
    width,
    store: { workspaceColoredProjectsOnly: enabled, workspaceProjectQuery: query },
    render: () => (
      <div className="bg-worktree-sidebar py-2 text-worktree-sidebar-foreground">
        <SidebarProjectQueryField />
      </div>
    )
  })
}

export const off = queryFixture(360, false)
export const on = queryFixture(360, true)
export const narrow = queryFixture(260, true)
export const withText = queryFixture(360, true, 'billing\npayroll')
