import { StyleSheet, View } from 'react-native'
import type { MobileGitSignal } from '../../../../src/shared/sidebar-list/catalog/mobile-project-sections-contract'
import type { WorkspaceStatusDefinition } from '../../../../src/shared/worktree/types'
import type { WorktreeTagColorMap } from '../../../../src/shared/worktree/worktree-tag-colors'
import { normalizeWorktreeTags } from '../../../../src/shared/worktree/worktree-tags'
import { workflowDotColor } from '../../theme/sidebar-status-colors'
import { useMobileColorScheme } from '../../theme/use-mobile-color-scheme'
import type { Translate } from '../../i18n/mobile-i18n'
import type { Worktree, WorktreeRowView } from '../workspace-list/workspace-list-types'
import { GitComparisonLine } from './GitComparisonLine'
import { WorktreeTagRow } from './WorktreeTagRow'
import { workspaceStatusDot } from './workspace-status-dot'
import { WORKTREE_ROW_LAYOUT } from './worktree-list-row-layout'

/** The workspace color: a faint wash and a stripe on the row's leading edge, as on the desktop card. */
export function WorkspaceTint({ tag }: { tag: string }) {
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        // Why (fork): cover the row's active accent border, so a tagged row shows one strip, not two.
        {
          left: -WORKTREE_ROW_LAYOUT.accentWidth,
          backgroundColor: tag + '14',
          borderLeftColor: tag,
          borderLeftWidth: 3
        }
      ]}
    />
  )
}

export type WorktreeRowAccentProps = {
  /** The desktop's Git sweep for this row: dirty and unpushed dots, and its parent or upstream counts. */
  git?: MobileGitSignal
  /** Null when the Tags property is off. */
  tagColors?: WorktreeTagColorMap | null
  compact?: boolean
  /** The host's workflow statuses, for the dot before the title. */
  workflows: readonly WorkspaceStatusDefinition[]
}

export type WorkflowDot = ReturnType<typeof workspaceStatusDot> & { color: string }

/** The workflow status as the desktop sidebar's dot: hollow when idle, filled with an open tab. */
export function useWorkflowDot(
  item: Worktree,
  workflows: readonly WorkspaceStatusDefinition[]
): WorkflowDot {
  const scheme = useMobileColorScheme()
  const workflow = workspaceStatusDot(item, workflows)
  return { ...workflow, color: workflowDotColor(workflow.color, workflow.filled, scheme) }
}

export function WorkflowStatusDot({ dot }: { dot: WorkflowDot }) {
  return (
    <View
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        borderWidth: 1.5,
        borderColor: dot.color,
        backgroundColor: dot.filled ? dot.color : 'transparent'
      }}
    />
  )
}

/** Below the meta line: the parent or upstream comparison, then the tags when the property is on. */
export function WorktreeRowGitAndTags({
  git,
  item,
  tagColors
}: {
  git: MobileGitSignal | undefined
  item: Worktree
  tagColors: WorktreeTagColorMap | null | undefined
}) {
  const tags = tagColors === null ? [] : normalizeWorktreeTags(item.tags)
  return (
    <>
      {git?.comparison && <GitComparisonLine comparison={git.comparison} />}
      {tags.length > 0 && <WorktreeTagRow tags={tags} tagColors={tagColors} />}
    </>
  )
}

/** The title's spoken name, with what the dot and stripe show without words. */
export function titleLabel(
  item: Worktree,
  view: WorktreeRowView,
  workflow: WorkflowDot,
  statusLive: boolean | undefined,
  tag: string | null,
  t: Translate
): string {
  const ownRow = !view.botWorkspace
  return [
    item.displayName || item.repo,
    (view.lineageDepth ?? 0) > 0 && t('components.worktreeListRow.child', 'Child'),
    ownRow && workflow.label,
    ownRow &&
      !workflow.filled &&
      statusLive &&
      t('components.worktreeListRow.noOpenTab', 'No open tab'),
    tag
  ]
    .filter(Boolean)
    .join(', ')
}

/** The branch repeats nothing when it is the title already; a folder's path always says something. */
export function showsIdentity(identity: boolean, metaText: string, item: Worktree): boolean {
  return (
    identity &&
    metaText !== '' &&
    (item.workspaceKind === 'folder-workspace' || metaText !== (item.displayName || item.repo))
  )
}
