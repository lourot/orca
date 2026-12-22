import { ipcMain } from 'electron'
import { getCommitMessageModelDiscoveryHostKey } from '../../../shared/source-control/ai/generation/commit-message-host-key'
import {
  isRollingTitleCandidate,
  rollingTitleConversation,
  type RollingAgentTitleArgs,
  type RollingAgentTitleResult
} from '../../../shared/rolling-agent-title'
import { resolveGenerationTarget } from '../../agent-hooks/first-work/first-work-generation-target'
import {
  generateConversationNameFromContext,
  resolveCommitMessageSettings as resolveTextGenerationParams
} from '../../text-generation/commit-message-text-generation'
import type { FilesystemHandlerContext } from './filesystem-handler-context'
import { resolveModelDiscoveryLocalPath } from './source-control/filesystem-source-control-ai-targets'

/**
 * Regenerates one agent tab's title from its opening request and recent turns.
 * Shares the Chat name (`conversationName`) action's agent, model and prompt options.
 */
export function registerFilesystemAgentRollingTitleHandlers(
  context: FilesystemHandlerContext
): void {
  const { store, commitMessageAgentEnv } = context
  ipcMain.handle(
    'agentStatus:generateRollingTitle',
    async (_event, args: RollingAgentTitleArgs): Promise<RollingAgentTitleResult> => {
      const conversation = rollingTitleConversation(args)
      if (!conversation) {
        return { success: false, error: 'No prompt to summarize.' }
      }
      const resolved = resolveTextGenerationParams(
        store.getSettings(),
        getCommitMessageModelDiscoveryHostKey(args.connectionId ?? null),
        'conversationName',
        null
      )
      if (!resolved.ok) {
        return { success: false, error: resolved.error }
      }

      // Why: title generation spawns its agent locally; an SSH workspace's files live on its host.
      if (args.connectionId) {
        return { success: false, error: 'Rolling titles are not available for SSH workspaces.' }
      }
      let cwd: string
      try {
        // Also accepts a folder-workspace root, which has no worktree meta.
        cwd = await resolveModelDiscoveryLocalPath(store, args.worktreePath)
      } catch {
        return { success: false, error: 'Workspace path is not authorized.' }
      }
      const target = await resolveGenerationTarget(cwd, resolved.params.agentId, {
        getAgentEnvResolvers: () => commitMessageAgentEnv
      })
      if (!target) {
        return { success: false, error: 'Could not prepare the title generation environment.' }
      }

      const generated = await generateConversationNameFromContext(
        conversation,
        resolved.params,
        target
      )
      if (!generated.success) {
        return { success: false, error: generated.error }
      }
      return isRollingTitleCandidate(generated.name)
        ? { success: true, title: generated.name }
        : { success: false, error: 'Generated text is not a title.' }
    }
  )
}
