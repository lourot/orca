import { AUTOMATION_WORKTREE_TAG } from '../../shared/worktree/worktree-tag-inheritance'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'

/** New-per-run workspaces get the tag at creation; this covers reused ones, and never fails the run. */
export async function tagExistingAutomationWorkspace(
  runtime: OrcaRuntimeService,
  workspaceId: string
): Promise<void> {
  try {
    await runtime.updateManagedWorktreeMeta(
      `id:${workspaceId}`,
      { tagChanges: { add: [AUTOMATION_WORKTREE_TAG] } },
      undefined
    )
  } catch (error) {
    console.warn(`Could not tag automation workspace ${workspaceId}:`, error)
  }
}
