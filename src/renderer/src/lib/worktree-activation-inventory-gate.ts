import type { AppState } from '@/store/types'
import { shouldAutoCreateInitialTerminal } from '@/components/terminal/initial-terminal'
import { workspaceHasSleepingAgentSessions } from './worktree-agent-activation-gate'

/** Check before resume consumes sleeping evidence or shell seeding bypasses the host inventory. */
export function workspaceNeedsAgentActivationGate(
  state: Pick<AppState, 'sleepingAgentSessionsByPaneKey' | 'reconcileWorktreeTabModel'>,
  worktreeId: string
): boolean {
  return (
    workspaceHasSleepingAgentSessions(state, worktreeId) ||
    (typeof window !== 'undefined' &&
      typeof window.api?.runtime?.call === 'function' &&
      typeof window.api?.pty?.listSessions === 'function' &&
      shouldAutoCreateInitialTerminal(
        state.reconcileWorktreeTabModel(worktreeId).renderableTabCount
      ))
  )
}
