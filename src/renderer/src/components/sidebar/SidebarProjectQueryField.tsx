import React from 'react'
import { useTranslation } from 'react-i18next'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import { isWorktreePaletteQueryTooLarge } from '../../../../shared/palette-match/worktree-palette-query-bounds'
import {
  joinWorkspaceProjectQuery,
  splitWorkspaceProjectQuery
} from '../../../../shared/workspace-view/workspace-project-query'
import WorkspaceKanbanSearchField from './WorkspaceKanbanSearchField'

// Escape in an empty field hands the keyboard back to the app.
function blurActiveElement(): void {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }
}

/**
 * The sidebar's typed filter: narrows workspaces to project headers, tags or titles containing the
 * text. A second "or" field appears while either field has text; matching either one keeps a row.
 */
export default function SidebarProjectQueryField(): React.JSX.Element {
  useTranslation()
  const query = useAppStore((s) => s.workspaceProjectQuery)
  const setQuery = useAppStore((s) => s.setWorkspaceProjectQuery)
  const isTooLarge = isWorktreePaletteQueryTooLarge(query)
  const [first, second] = splitWorkspaceProjectQuery(query)
  return (
    <div className="flex shrink-0 flex-col gap-1 px-2 pb-1.5" data-sidebar-project-query="">
      <WorkspaceKanbanSearchField
        query={first}
        isFiltering={!isTooLarge && first.trim() !== ''}
        isTooLarge={isTooLarge}
        onQueryChange={(text) => setQuery(joinWorkspaceProjectQuery(text, second))}
        onClear={() => setQuery(joinWorkspaceProjectQuery('', second))}
        onClose={blurActiveElement}
        label={translate('workspace.projectQuery.label', 'Filter projects, tags and workspaces')}
        className="w-full"
      />
      {query !== '' ? (
        <WorkspaceKanbanSearchField
          query={second}
          isFiltering={!isTooLarge && second.trim() !== ''}
          isTooLarge={isTooLarge}
          onQueryChange={(text) => setQuery(joinWorkspaceProjectQuery(first, text))}
          onClear={() => setQuery(joinWorkspaceProjectQuery(first, ''))}
          onClose={blurActiveElement}
          label={translate('workspace.projectQuery.orLabel', 'Or match…')}
          className="w-full"
        />
      ) : null}
    </div>
  )
}
