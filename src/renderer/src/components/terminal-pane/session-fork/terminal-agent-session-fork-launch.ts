import { toast } from 'sonner'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { settleAgentTabLaunch } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab-host-agents'
import { newAgentPromptOutcome } from '@/lib/agent-session/launch/prompt/new-agent-prompt-outcome'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { workspaceKindForWorktreeId } from '../../../../../shared/agent-launch/contracts/workspace-launch-kind'
import {
  adoptAgentSessionLaunchVerdict,
  planAgentSessionLaunch
} from '@/lib/agent-session/launch/routing/agent-session-launch-plan'
import { useAppStore } from '@/store'
import type { ProjectExecutionRuntimeResolution } from '../../../../../shared/execution-host/project-execution-runtime'
import { copyAgentSessionForkContext } from './terminal-agent-session-fork-clipboard'
import { getForkAgentLaunchPlatform } from './terminal-agent-session-fork-launch-platform'
import type { PreparedAgentSessionFork } from './terminal-agent-session-fork'

type ForkLaunchTarget = {
  worktreeId: string
  worktreePath: string | null | undefined
  repo: { connectionId?: string | null } | null | undefined
  projectRuntime: ProjectExecutionRuntimeResolution | undefined
  groupId?: string
  /** Reveals a newly created fork workspace; absent when the fork stays in the source's. */
  reveal?: (providesInitialSurface: boolean) => boolean
  openedMessage: string
}

/** Opens the fork agent in a new tab of `target`, falling back to copying its context. */
export async function launchForkAgent(
  fork: PreparedAgentSessionFork,
  resumeAgentArgs: string | null,
  target: ForkLaunchTarget
): Promise<boolean> {
  if (!fork.agent) {
    target.reveal?.(false)
    return copyAgentSessionForkContext(fork)
  }
  const requestId = createNonSecureContextUuid()
  // Why: a chat never applies argv, so a full-conversation fork must open as a terminal.
  const agentSessionLaunchPlan = resumeAgentArgs
    ? adoptAgentSessionLaunchVerdict({
        route: 'terminal-tui',
        requestId,
        agent: fork.agent,
        worktreeId: target.worktreeId
      })
    : planAgentSessionLaunch(useAppStore.getState(), {
        requestId,
        agent: fork.agent,
        workspace: {
          kind: workspaceKindForWorktreeId(target.worktreeId),
          worktreeId: target.worktreeId
        },
        prompt: fork.prompt,
        promptDelivery: 'draft'
      })
  const launchPlatform = getForkAgentLaunchPlatform({
    repo: target.repo,
    worktreePath: target.worktreePath,
    projectRuntime: target.projectRuntime
  })
  const { reveal } = target
  const result = launchAgentInNewTabWithOutcome({
    agent: fork.agent,
    worktreeId: target.worktreeId,
    ...(target.groupId ? { groupId: target.groupId } : {}),
    launchSource: 'terminal_context_menu',
    // Why: the resumed conversation already holds the history, so sending the
    // scrollback draft too would make the agent read it back as new input. The fork argv replaces
    // the settings defaults on purpose: like resolveResumeLaunchRecipe, a resume never widens to them.
    ...(resumeAgentArgs
      ? { agentArgs: resumeAgentArgs }
      : { prompt: fork.prompt, promptDelivery: 'draft' as const }),
    ...(fork.agent === 'codex' && fork.codexForkContext?.status === 'available'
      ? {
          agentEnvOverride: fork.codexForkContext.env
        }
      : {}),
    agentSessionLaunchPlan,
    // The launcher opens the fork surface; revealing must not seed a sibling shell.
    ...(reveal ? { beforeSurfaceOpen: () => reveal(true) } : {}),
    ...(launchPlatform ? { launchPlatform } : {})
  })
  const settled = await settleAgentTabLaunch(result)
  const delivery =
    (result && !('refused' in result) ? result.promptDeliveryResult : undefined) ??
    (settled.kind === 'structured' ? settled.promptDeliveryResult : undefined)
  if (
    (settled.kind !== 'terminal' && settled.kind !== 'structured') ||
    (delivery && !(await newAgentPromptOutcome({ delivery })).delivered)
  ) {
    reveal?.(false)
    return copyAgentSessionForkContext(fork)
  }
  toast.success(target.openedMessage)
  return true
}
