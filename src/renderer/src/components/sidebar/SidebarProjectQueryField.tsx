import React from 'react'
import { Palette } from 'lucide-react'
import { Toggle } from '@/components/ui/toggle'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslation } from 'react-i18next'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import { isWorktreePaletteQueryTooLarge } from '../../../../shared/palette-match/worktree-palette-query-bounds'
import {
  joinWorkspaceProjectQuery,
  splitWorkspaceProjectQuery
} from '../../../../shared/workspace-view/workspace-project-query'
import WorkspaceKanbanSearchField from './workspace-board/search/WorkspaceKanbanSearchField'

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
  const coloredOnly = useAppStore((s) => s.workspaceColoredProjectsOnly)
  const setColoredOnly = useAppStore((s) => s.setWorkspaceColoredProjectsOnly)
  const colorLabel = translate(
    'workspace.projectQuery.coloredProjects',
    'Projects with colored workspaces'
  )
  const isTooLarge = isWorktreePaletteQueryTooLarge(query)
  const [first, second] = splitWorkspaceProjectQuery(query)
  return (
    <div className="flex shrink-0 flex-col gap-1 px-2 pb-1.5" data-sidebar-project-query="">
      <div className="flex items-center gap-1">
        <WorkspaceKanbanSearchField
          query={first}
          isFiltering={!isTooLarge && first.trim() !== ''}
          isTooLarge={isTooLarge}
          onQueryChange={(text) => setQuery(joinWorkspaceProjectQuery(text, second))}
          onClear={() => setQuery(joinWorkspaceProjectQuery('', second))}
          onClose={blurActiveElement}
          label={translate('workspace.projectQuery.label', 'Filter projects, tags and workspaces')}
          className="min-w-0 flex-1"
        />
        <Tooltip>
          <TooltipTrigger asChild>
            {/* TooltipTrigger owns data-state too; keep it off the toggle's on/off state. */}
            <span className="inline-flex shrink-0">
              <Toggle
                variant="segmented"
                size="sm"
                className="size-7 min-w-7 shrink-0"
                aria-label={colorLabel}
                pressed={coloredOnly}
                onPressedChange={setColoredOnly}
              >
                <Palette className="size-4" aria-hidden="true" />
              </Toggle>
            </span>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {colorLabel}
          </TooltipContent>
        </Tooltip>
      </div>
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
