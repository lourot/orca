import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import { parseExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { useAppStore } from '@/store/index'
import { ensureAgentStartupInTerminal } from '@/lib/workspace/creation/new-workspace'
import { queueWorkspaceActivationTerminalFocus } from '@/lib/workspace/activation/workspace-activation-terminal-focus'
import { seedAgentTabStateAfterWorktreeCreate } from '@/lib/workspace/creation/worktree-creation-agent-seeds'
import type { ActivateAndRevealResult } from '@/lib/workspace/activation/worktree-activation-outcome'
import type { WorktreeCreationRequest } from '@/lib/workspace/creation/pending-worktree-creation'
import { persistCreationMetadata } from '@/lib/workspace/creation/worktree-creation-meta'
import { findFirstIndexedWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner-index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'

export async function completeWorktreeCreation(args: {
  creationId: string
  request: WorktreeCreationRequest
  worktreeId: string
  structuredLaunchAccepted: boolean
  activation: ActivateAndRevealResult | false
  primaryTabId: string | null
  startupTerminalTabId?: string
  startupAgent?: TuiAgent
  backendSpawned: boolean
  /** The host was asked to plan the agent launch, so the desktop's plan never runs. */
  hostPlannedStartup: boolean
  focusOnCompletion: boolean
}): Promise<void> {
  const { request } = args
  // Why: clearing synchronously after activation lets React commit the panel-to-terminal swap in one frame.
  useAppStore.getState().removePendingWorktreeCreation(args.creationId, { cleanupVm: false })
  // Why: an agent the host planned but did not start has no tab to seed and is not the window's to start.
  const hostAgentMissing = args.hostPlannedStartup && !args.backendSpawned
  if (!args.structuredLaunchAccepted && !hostAgentMissing) {
    seedAgentTabStateAfterWorktreeCreate({
      request,
      worktreeId: args.worktreeId,
      primaryTabId: args.primaryTabId,
      startupTerminalTabId: args.startupTerminalTabId,
      startupAgent: args.startupAgent,
      backendSpawned: args.backendSpawned
    })
  }
  const paired =
    parseExecutionHostId(request.workspaceRunContext?.hostId ?? request.executionHostId)?.kind ===
      'runtime' ||
    Boolean(runtimeEnvironmentIdOrLocalUnlessTwin(useAppStore.getState(), args.worktreeId))
  const deferred =
    !args.structuredLaunchAccepted &&
    !args.backendSpawned &&
    !args.hostPlannedStartup &&
    (!paired || request.ephemeralVmRecipe)
      ? (request.startupPlan ?? request.creationStartup?.legacy().startupPlan)
      : null
  if (deferred) {
    void ensureAgentStartupInTerminal({
      worktreeId: args.worktreeId,
      primaryTabId: args.primaryTabId,
      startup: deferred
    })
  }
  if (
    !args.structuredLaunchAccepted &&
    !request.suppressTerminalFocusOnCompletion &&
    args.focusOnCompletion
  ) {
    queueWorkspaceActivationTerminalFocus(args.worktreeId, args.activation)
  }
}

/**
 * Starts saving the composer's note and tags without delaying the handoff. Call it before
 * activation: the tags reach the store synchronously, so activation's filter lift keeps a
 * sidebar tag filter they match.
 */
export function startCreationMetadataSave(
  request: WorktreeCreationRequest,
  worktreeId: string
): Promise<void> {
  return persistCreationMetadata({
    worktreeId,
    workspaceName: request.displayName ?? request.name,
    note: request.note,
    tags: request.tags,
    currentTags:
      request.tags === undefined
        ? undefined
        : findFirstIndexedWorktree(selectWorktreesByRepo(useAppStore.getState()), worktreeId)?.tags,
    write: (id, updates) => useAppStore.getState().updateWorktreeMeta(id, updates)
  })
}
