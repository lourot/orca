import { createSidebarAgentRevealSelector } from '../../sidebar-agent-reveal-targets'
import { useEffect, useId, useMemo, useSyncExternalStore } from 'react'
import { ListTree } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import type { HostSectionRow } from '../../../../../../shared/sidebar-list/hosts/host-section-rows'
import { revealSidebarAgents, sidebarHasHiddenAgents } from '../../sidebar-agent-reveal'
import {
  pruneWorktreeAgentExpansions,
  readWorktreeAgentExpansionRevision,
  subscribeWorktreeAgentExpansions
} from '../../workspace-card/activity/worktree-card-agents-expansion-state'
import { getIndexedAllWorktrees } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { getFolderWorkspaceWorktree } from '../../../../../../shared/folder-workspaces/folder-workspace-worktree'
import {
  readHiddenVmCheckouts,
  subscribeHiddenVmCheckouts
} from '@/runtime/ephemeral-vm/vm-create-hidden-checkouts'

/** Reveal all known sidebar agents, including those outside the current filters. */
export function RevealAgentsButton({
  visibleRows
}: {
  visibleRows: readonly HostSectionRow[]
}): React.JSX.Element {
  const selectTargets = useMemo(() => createSidebarAgentRevealSelector(), [])
  useSyncExternalStore(subscribeHiddenVmCheckouts, readHiddenVmCheckouts)
  useSyncExternalStore(subscribeWorktreeAgentExpansions, readWorktreeAgentExpansionRevision)
  const {
    targets,
    hidden: hasHiddenAgents,
    worktrees,
    folders,
    ready
  } = useAppStore(
    useShallow((state) => {
      const targets = selectTargets(state)
      return {
        targets,
        hidden: sidebarHasHiddenAgents(state, targets, visibleRows),
        worktrees: selectWorktreesByRepo(state),
        folders: selectFolderWorkspaces(state),
        ready: state.startupWorktreeRefreshCompleted
      }
    })
  )
  useEffect(() => {
    if (!ready) {
      return
    }
    pruneWorktreeAgentExpansions(
      new Set([
        ...getIndexedAllWorktrees(worktrees).map((row) => row.id),
        ...folders.map((row) => getFolderWorkspaceWorktree(row).id)
      ])
    )
  }, [ready, worktrees, folders])
  const t = useTranslate()
  useUiLanguageRevision()
  const descriptionId = useId()
  const label = t('sidebar.revealAgents.label', 'Reveal all agents')
  const description = t(
    'sidebar.revealAgents.hidden',
    'Some agents are hidden by filters or collapsed rows.'
  )
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            'inline-flex rounded-md',
            hasHiddenAgents ? 'bg-foreground/10 text-foreground' : 'text-muted-foreground'
          )}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={label}
            aria-describedby={hasHiddenAgents ? descriptionId : undefined}
            data-agents-hidden={hasHiddenAgents ? 'true' : undefined}
            data-workspace-board-preserve-open=""
            disabled={targets.workspaces.length === 0}
            onClick={revealSidebarAgents}
          >
            <ListTree className="size-3.5" aria-hidden="true" />
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {label}
      </TooltipContent>
      {hasHiddenAgents ? (
        <span id={descriptionId} className="sr-only">
          {description}
        </span>
      ) : null}
    </Tooltip>
  )
}
