import type { GlobalSettings } from '../../../../../shared/global-settings-types'
import type { SourceControlAiSettingsPatch } from '../../../../../shared/source-control/ai/settings/source-control-ai-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import { AiTextActionRecipeSetting } from '../AiTextActionRecipeSetting'
import { getChatNamingSearchEntry } from './chat-naming-search'

type ChatNamingSettingProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
  writeSourceControlAiSettings: (patch: SourceControlAiSettingsPatch) => Promise<void>
  /** The host picked in Settings; only the auto-name switch is host-run. */
  hostScope: SettingsHostScope
  onDirtyChange?: (dirty: boolean) => void
  forceVisible?: boolean
}

export function ChatNamingSetting({
  settings,
  updateSettings,
  writeSourceControlAiSettings,
  hostScope,
  onDirtyChange,
  forceVisible = false
}: ChatNamingSettingProps): React.JSX.Element | null {
  const t = useTranslate()
  return (
    <AiTextActionRecipeSetting
      actionId="conversationName"
      sectionId="chat-names"
      searchEntry={getChatNamingSearchEntry()}
      enabled={settings.nativeChatAutoName !== false}
      onEnabledChange={(checked) => void updateSettings({ nativeChatAutoName: checked })}
      enableLabel={t('settings.chat.names.enable', 'Name chats automatically')}
      saveFailedMessage={t('settings.chat.names.saveFailed', 'Could not save chat name settings.')}
      settings={settings}
      writeSourceControlAiSettings={writeSourceControlAiSettings}
      onDirtyChange={onDirtyChange}
      forceVisible={forceVisible}
    />
  )
}

/** Where a naming run's usage lands depends on the saved Antigravity sign-in method. */
function antigravityNamingCopy(
  t: Translate,
  method: AntigravityChatAuthConfig['method'] | undefined
): string {
  switch (method) {
    case 'oauth-business':
      return t(
        'settings.chat.names.antigravityEnterprise',
        'Sends each chat’s first message to Antigravity to name it, which uses your Gemini Enterprise quota.'
      )
    case 'gemini-api-key':
      return t(
        'settings.chat.names.antigravityApiKey',
        'Sends each chat’s first message to Antigravity to name it, billed to your Gemini API key.'
      )
    case 'agent-platform':
      return t(
        'settings.chat.names.antigravityAgentPlatform',
        'Sends each chat’s first message to Antigravity to name it, billed to your Google Cloud project.'
      )
    case 'oauth-personal':
    case undefined:
      return t(
        'settings.chat.names.antigravityGoogle',
        'Sends each chat’s first message to Antigravity to name it, which uses your Antigravity quota on your Google account.'
      )
  }
}
