import type { AppState } from '@/store/types'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { resolveExactWorktreeRoute } from '@/lib/workspace/ownership/worktree-owner-route'
import { automationRuntimePairingRevision } from '@/components/automations/hosts/automation-authority-identity'
import {
  toRuntimeExecutionHostId,
  toSshExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { folderWorkspaceToWorktree } from '../../../../shared/folder-workspaces/folder-workspace-worktree'
import type { Worktree } from '../../../../shared/worktree/types'
import type { AutomationStartedRun } from '../../../../shared/remote-runtime/session-graph/runtime-client-events'
import type { AutomationAuthorityRef } from '../../../../shared/automations/ownership/automation-owner-ref'

export type StartedAutomationWorkspace = {
  startedRun: AutomationStartedRun
  authority: AutomationAuthorityRef
}

export type StartedAutomationWorkspaceResolution =
  | { kind: 'ready'; worktree: Worktree; hostId: ExecutionHostId }
  | { kind: 'waiting' }
  | { kind: 'discarded'; reason: string }

type ResolutionState = Pick<
  AppState,
  | 'worktreesByRepo'
  | 'folderWorkspaces'
  | 'repos'
  | 'runtimeEnvironments'
  | 'sshTargetGenerations'
  | 'sshTargetsHydrated'
  | 'sshStateByEnvironment'
>

type Expected = { hostId: ExecutionHostId; runtimeEnvironmentId: string | null }

/** Checks the captured SSH generation against the authority that owns the target, never a guess. */
function sshGenerationVerdict(
  generations: ReadonlyMap<string, number> | undefined,
  hydrated: boolean,
  targetId: string,
  generation: number
): 'current' | 'waiting' | 'stale' {
  const current = generations?.get(targetId)
  if (current === undefined) {
    return hydrated ? 'stale' : 'waiting'
  }
  return current === generation ? 'current' : 'stale'
}

function expectedOwner(
  state: ResolutionState,
  detail: StartedAutomationWorkspace
): Expected | StartedAutomationWorkspaceResolution {
  const { authority } = detail
  const selector = detail.startedRun.owner.selector
  if (selector.kind === 'orphan') {
    return { kind: 'discarded', reason: 'orphan-owner' }
  }
  if (authority.kind === 'desktop') {
    if (selector.kind === 'self') {
      return { hostId: 'local', runtimeEnvironmentId: null }
    }
    const verdict = sshGenerationVerdict(
      state.sshTargetGenerations,
      state.sshTargetsHydrated,
      selector.targetId,
      selector.targetGeneration
    )
    return verdict === 'current'
      ? { hostId: toSshExecutionHostId(selector.targetId), runtimeEnvironmentId: null }
      : verdict === 'waiting'
        ? { kind: 'waiting' }
        : { kind: 'discarded', reason: 'ssh-generation-changed' }
  }
  const environmentId = authority.environmentId
  const pairing = automationRuntimePairingRevision(state.runtimeEnvironments ?? [], environmentId)
  if (pairing !== authority.pairingRevision) {
    return { kind: 'discarded', reason: 'pairing-changed' }
  }
  if (selector.kind === 'self') {
    return { hostId: toRuntimeExecutionHostId(environmentId), runtimeEnvironmentId: environmentId }
  }
  const bucket = state.sshStateByEnvironment?.get(environmentId)
  const verdict = sshGenerationVerdict(
    bucket?.targetGenerations,
    bucket?.targetsHydrated === true,
    selector.targetId,
    selector.targetGeneration
  )
  return verdict === 'current'
    ? { hostId: toSshExecutionHostId(selector.targetId), runtimeEnvironmentId: environmentId }
    : verdict === 'waiting'
      ? { kind: 'waiting' }
      : { kind: 'discarded', reason: 'ssh-generation-changed' }
}

function candidateRows(state: ResolutionState, workspaceId: string): Worktree[] {
  const worktrees = Object.values(selectWorktreesByRepo(state))
    .flat()
    .filter((worktree) => worktree.id === workspaceId)
  const folders = selectFolderWorkspaces(state)
    .map((folder) => folderWorkspaceToWorktree(folder))
    .filter((worktree) => worktree.id === workspaceId)
  return [...worktrees, ...folders]
}

/** True when this row's exact route is the expected owner, not a same-id twin on another authority. */
function routeMatches(state: ResolutionState, row: Worktree, expected: Expected): boolean {
  if ((row.hostId ?? 'local') !== expected.hostId) {
    return false
  }
  const route = resolveExactWorktreeRoute(state, {
    ...row,
    hostId: row.hostId ?? 'local'
  })
  if (route.kind !== 'resolved') {
    return false
  }
  return (route.route.runtimeEnvironmentId ?? null) === expected.runtimeEnvironmentId
}

/**
 * Converts a started run's authority-relative owner into the renderer row to expand. Ambiguity
 * (two rows sharing the id and host under different authorities) discards the decoration: the
 * sidebar expansion helper cannot tell such twins apart, and guessing could open the wrong one.
 */
export function resolveStartedAutomationWorkspace(
  state: ResolutionState,
  detail: StartedAutomationWorkspace
): StartedAutomationWorkspaceResolution {
  const expected = expectedOwner(state, detail)
  if ('kind' in expected) {
    return expected
  }
  const rows = candidateRows(state, detail.startedRun.workspaceId)
  const sameHost = rows.filter((row) => (row.hostId ?? 'local') === expected.hostId)
  const matching = sameHost.filter((row) => routeMatches(state, row, expected))
  if (sameHost.length > 1) {
    return { kind: 'discarded', reason: 'ambiguous-host-copy' }
  }
  if (matching.length === 1) {
    return { kind: 'ready', worktree: matching[0], hostId: expected.hostId }
  }
  return sameHost.length === 0
    ? { kind: 'waiting' }
    : { kind: 'discarded', reason: 'route-mismatch' }
}
