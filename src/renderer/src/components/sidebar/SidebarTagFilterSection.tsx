import React, { useMemo } from 'react'
import { Circle, Eye, EyeOff, Folder, Tag } from 'lucide-react'
import { useAppStore } from '@/store'
import { WorktreeTagIcon } from './worktree-tag-color'
import { useAllWorktrees } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import {
  collectWorkspaceTagFilterLabels,
  cycleWorkspaceTagFilterState,
  getWorkspaceTagFilterState,
  NO_TAG_FILTER_LABEL,
  type WorkspaceTagFilterState
} from '../../../../shared/workspace-view/workspace-tag-filter'

function stateName(state: WorkspaceTagFilterState | null): string {
  if (state === 'show') {
    return translate('workspace.tagFilter.stateShown', 'shown only')
  }
  if (state === 'hide') {
    return translate('workspace.tagFilter.stateHidden', 'hidden')
  }
  return translate('workspace.tagFilter.stateNeutral', 'no filter')
}

function StateIcon({ state }: { state: WorkspaceTagFilterState | null }): React.JSX.Element {
  if (state === 'show') {
    return <Eye className="size-3.5 text-foreground" aria-hidden />
  }
  if (state === 'hide') {
    return <EyeOff className="size-3.5 text-foreground" aria-hidden />
  }
  return <Circle className="size-3 text-muted-foreground/50" aria-hidden />
}

function TagFilterRow({
  label,
  displayName,
  icon,
  entries,
  onCycle
}: {
  label: string
  displayName: string
  icon: React.ReactNode
  entries: readonly string[]
  onCycle: (label: string) => void
}): React.JSX.Element {
  const state = getWorkspaceTagFilterState(entries, label)
  return (
    <DropdownMenuItem
      aria-label={translate('workspace.tagFilter.rowLabel', '{{value0}}: {{value1}}', {
        value0: displayName,
        value1: stateName(state)
      })}
      data-tag-filter-label={label}
      data-tag-filter-state={state ?? 'neutral'}
      onSelect={(event) => {
        // Why: keep the menu open so several labels can be set in one go.
        event.preventDefault()
        onCycle(label)
      }}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{displayName}</span>
      <StateIcon state={state} />
    </DropdownMenuItem>
  )
}

/** Mounted with the open submenu, so closed menus never scan every workspace for labels. */
function TagFilterRows({
  entries,
  setEntries
}: {
  entries: readonly string[]
  setEntries: (entries: readonly string[]) => void
}): React.JSX.Element {
  const worktrees = useAllWorktrees()
  const folderWorkspaces = useAppStore((s) => selectFolderWorkspaces(s))
  const repos = useAppStore((s) => s.repos)
  const labels = useMemo(
    () =>
      collectWorkspaceTagFilterLabels({
        tagLists: [
          ...worktrees.map((worktree) => worktree.tags),
          ...folderWorkspaces.map((workspace) => workspace.tags)
        ],
        projectPaths: [
          ...repos.map((repo) => repo.path),
          ...folderWorkspaces.map((workspace) => workspace.folderPath)
        ],
        entries
      }),
    [entries, folderWorkspaces, repos, worktrees]
  )
  const onCycle = (label: string): void => setEntries(cycleWorkspaceTagFilterState(entries, label))
  return (
    <>
      <TagFilterRow
        label={NO_TAG_FILTER_LABEL}
        displayName={translate('workspace.tagFilter.noTag', 'No tag')}
        icon={<Tag className="size-3.5 text-muted-foreground/50" aria-hidden />}
        entries={entries}
        onCycle={onCycle}
      />
      {labels.length > 0 ? <DropdownMenuSeparator /> : null}
      <div className="max-h-72 overflow-y-auto scrollbar-sleek">
        {labels.map((entry) => (
          <TagFilterRow
            key={entry.label}
            label={entry.label}
            displayName={entry.label}
            icon={
              entry.derived && !entry.manual ? (
                <Folder className="size-3.5" aria-hidden />
              ) : (
                <WorktreeTagIcon tag={entry.label} className="size-3.5" />
              )
            }
            entries={entries}
            onCycle={onCycle}
          />
        ))}
      </div>
    </>
  )
}

/** Workspace options "Tags": each label, and No tag, cycles through no filter, shown only, and hidden. */
const SidebarTagFilterSection = React.memo(function SidebarTagFilterSection({
  preserveWorkspaceBoardOpen = false
}: {
  preserveWorkspaceBoardOpen?: boolean
}) {
  useUiLanguageRevision()
  const entries = useAppStore((s) => s.workspaceTagFilter)
  const setEntries = useAppStore((s) => s.setWorkspaceTagFilter)
  const summary =
    entries.length === 0
      ? translate('workspace.tagFilter.summaryAll', 'All')
      : translate('workspace.tagFilter.summaryCount', '{{count}} set', {
          count: entries.length
        })

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <span className="flex flex-1 items-center justify-between gap-3">
          <span>{translate('workspace.tagFilter.title', 'Tags')}</span>
          <span className="min-w-0 truncate text-[11px] font-medium text-muted-foreground">
            {summary}
          </span>
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent
        className="w-64"
        data-workspace-board-preserve-open={preserveWorkspaceBoardOpen ? '' : undefined}
      >
        <div className="flex items-center justify-between px-2 py-1">
          <span className="text-[11px] font-semibold text-muted-foreground">
            {translate('workspace.tagFilter.title', 'Tags')}
          </span>
          <button
            type="button"
            onClick={() => setEntries([])}
            className="rounded-full px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-40 disabled:hover:bg-transparent"
            disabled={entries.length === 0}
          >
            {translate('workspace.tagFilter.clear', 'Clear')}
          </button>
        </div>
        <p className="px-2 pb-1 text-[11px] text-muted-foreground">
          {translate(
            'workspace.tagFilter.hint',
            'Click to cycle: shown only, hidden, no filter. Hidden wins.'
          )}
        </p>
        <TagFilterRows entries={entries} setEntries={setEntries} />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
})

export default SidebarTagFilterSection
