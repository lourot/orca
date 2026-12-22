import type { Store } from '../../persistence/loading-store/store'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { AgentAwakeService } from '../../power/agent-awake-service'
import { withEffectiveSharedCodexServersSetting } from '../../codex/app-server/shared-servers/codex-shared-server-rollout'

/**
 * The window's `settings:set` write: same sanitizers, normalizers and side effects for every caller.
 * Without `originWebContentsId`, every window receives `settings:changed`.
 */
export async function applySettingsUpdate(
  store: Store,
  agentAwakeService: AgentAwakeService | undefined,
  args: Partial<GlobalSettings>,
  options: { originWebContentsId?: number }
): Promise<GlobalSettings> {
  // Lazy so startup skips the normalizers; a failed chunk load commits nothing and a retry re-imports.
  const { handleSettingsSet } = await import('./settings-set-handler')
  const { sanitizedArgs, before, result } = await handleSettingsSet(
    store,
    agentAwakeService,
    options.originWebContentsId,
    args
  )
  if ('appIcon' in sanitizedArgs && before.appIcon !== result.appIcon) {
    const { applyAppIcon } = await import('../../window/desktop-integration/app-icon')
    applyAppIcon(result.appIcon)
  }
  if ('aiVaultSearch' in sanitizedArgs) {
    const { applySessionSearchSettingsChange } =
      await import('../../ai-vault-search/session-search-enablement')
    applySessionSearchSettingsChange(before, result)
  }
  return withEffectiveSharedCodexServersSetting(store.getSettings())
}
