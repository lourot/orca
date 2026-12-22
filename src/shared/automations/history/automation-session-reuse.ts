/** Share previous-agent reuse policy across desktop/headless hosts; callers supply pane status/liveness. */
import type { AgentType } from '../../agent-status/contracts/agent-status-types'
import type { AutomationRun } from './automation-run'
import type { TuiAgent } from '../../agent-launch/catalog/tui-agent'
import type { WorkspaceRunContext } from '../../work-items/task-source-context'
import { parseExecutionHostId } from '../../execution-host/execution-host'
import { normalizeRuntimePathForComparison } from '../../file-access/cross-platform-path'
import { windowsDriveSeparatorKey } from '../../terminal/pty/lifecycle/pty-session-id-format'

export type AutomationSessionTarget = Pick<WorkspaceRunContext, 'hostId' | 'repoId' | 'path'> & {
  runtimeEnvironmentId?: string | null
}

export type ReusableAutomationRun = AutomationRun & {
  terminalPaneKey: string
  terminalPtyId: string
}

/** Dispatch order is the order runs took their pane; a run never dispatched falls back to its start. */
export function automationRunRecency(run: AutomationRun): number {
  return run.dispatchedAt ?? run.startedAt ?? run.createdAt
}

/** `busy`: a live pane of this automation still holds its agent mid-turn, or a run still in flight,
 *  and no other pane is idle. A second session beside it is what reuse exists to prevent. */
export type AutomationSessionReuse<Session> =
  | { kind: 'reuse'; session: Session }
  | { kind: 'busy' }
  | { kind: 'none' }

export function findReusableAutomationRun<Session>(args: {
  automationId: string
  agentId: TuiAgent
  worktreeId: string
  target: AutomationSessionTarget
  currentRunId: string
  runs: readonly AutomationRun[]
  agentStatusForPane: (paneKey: string) => { state: string; agentType?: AgentType } | undefined
  /** The run's session while its pane still holds the run's own PTY; null otherwise. */
  liveSession: (run: ReusableAutomationRun) => Session | null
}): AutomationSessionReuse<Session> {
  const ownRuns = args.runs
    .filter((run) => run.id !== args.currentRunId && run.automationId === args.automationId)
    .sort((left, right) => automationRunRecency(right) - automationRunRecency(left))
  const seenPaneKeys = new Set<string>()
  let busy = false
  for (const run of ownRuns) {
    // A pane belongs to its newest run: an older record of it is never a candidate.
    if (!run.terminalPaneKey || seenPaneKeys.has(run.terminalPaneKey)) {
      continue
    }
    seenPaneKeys.add(run.terminalPaneKey)
    if (
      !holdsRunPane(run, args.worktreeId) ||
      (run.runContext &&
        (parseExecutionHostId(run.runContext.hostId)?.id !== args.target.hostId ||
          run.runContext.repoId !== args.target.repoId ||
          normalizeRuntimePathForComparison(run.runContext.path) !==
            normalizeRuntimePathForComparison(args.target.path)))
    ) {
      continue
    }
    // No agent, or another one, means the pane no longer holds this automation's session.
    const status = args.agentStatusForPane(run.terminalPaneKey)
    if (!status || !isAgentOf(status, args.agentId)) {
      continue
    }
    const session = args.liveSession(run)
    if (!session) {
      continue
    }
    if (isFinishedRun(run) && status.state === 'done') {
      return { kind: 'reuse', session }
    }
    busy = true
  }
  return busy ? { kind: 'busy' } : { kind: 'none' }
}

function holdsRunPane(run: AutomationRun, worktreeId: string): run is ReusableAutomationRun {
  return (
    // Why the key: a run saved under the other drive-separator spelling is still this workspace's.
    !!run.workspaceId &&
    windowsDriveSeparatorKey(run.workspaceId) === windowsDriveSeparatorKey(worktreeId) &&
    Boolean(run.terminalPaneKey) &&
    Boolean(run.terminalPtyId)
  )
}

/** A failed run's pane is as reusable as a completed one's once its agent is idle again. */
function isFinishedRun(run: AutomationRun): boolean {
  return run.status === 'completed' || run.status === 'dispatch_failed'
}

function isAgentOf(status: { agentType?: AgentType }, agentId: TuiAgent): boolean {
  return !status.agentType || status.agentType === 'unknown' || status.agentType === agentId
}
