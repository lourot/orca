import type { CSSProperties } from 'react'
import { useAppStore } from '../store'
import { selectKnownWorktreeById } from '../store/workspaces/selection/known-worktree-selection'
import { normalizeWorkspaceColorTag } from '../../../shared/workspace-color-tag'

type WorkspaceChromeTintVariable = '--tab-active-base' | '--bg-titlebar'
type WorkspaceChromeTintStyle = CSSProperties & Partial<Record<WorkspaceChromeTintVariable, string>>

/** Mix against the app background so both bars share a tint independent of the pane theme. */
export function getWorkspaceChromeTint(colorTag: string | null | undefined): string | undefined {
  const tag = normalizeWorkspaceColorTag(colorTag)
  return tag ? `color-mix(in srgb, ${tag} 20%, var(--background))` : undefined
}

/** Style setting `variable` to the workspace's chrome tint; subscribes to the tag only, not the
 *  whole row. Undefined when untagged, so the chrome keeps its default. */
export function useWorkspaceChromeTintStyle(
  worktreeId: string | null,
  variable: WorkspaceChromeTintVariable
): WorkspaceChromeTintStyle | undefined {
  const colorTag = useAppStore((s) => selectKnownWorktreeById(s, worktreeId)?.colorTag)
  const tint = getWorkspaceChromeTint(colorTag)
  return tint ? { [variable]: tint } : undefined
}
