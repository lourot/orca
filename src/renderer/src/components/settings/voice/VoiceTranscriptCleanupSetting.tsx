import type { GlobalSettings } from '../../../../../shared/global-settings-types'
import type { VoiceSettings } from '../../../../../shared/speech-types'
import type { SourceControlAiSettingsPatch } from '../../../../../shared/source-control/ai/settings/source-control-ai-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import { AiTextActionRecipeSetting } from '../AiTextActionRecipeSetting'
import { SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { getTranscriptCleanupSearchEntry } from './voice-pane-search'

/** The agent note switch, then AI cleanup: the switch and recipe for the dictation-cleanup agent. */
export function VoiceTranscriptCleanupSetting({
  settings,
  voiceSettings,
  updateVoiceSettings,
  writeSourceControlAiSettings
}: {
  settings: GlobalSettings
  voiceSettings: VoiceSettings
  updateVoiceSettings: (updates: Partial<VoiceSettings>) => void
  writeSourceControlAiSettings: (patch: SourceControlAiSettingsPatch) => Promise<void>
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <>
      <SettingsSwitchRow
        label={t('settings.voice.cleanup.markForAgents', 'Mark dictated text for agents')}
        description={t(
          'settings.voice.cleanup.markForAgentsDescription',
          'Wraps text inserted into agent terminals and chats in a note that it was dictated and may contain misspellings. That text lands once, when you stop dictating.'
        )}
        checked={voiceSettings.markDictatedTextForAgents !== false}
        onChange={() =>
          updateVoiceSettings({
            markDictatedTextForAgents: voiceSettings.markDictatedTextForAgents === false
          })
        }
      />
      <AiTextActionRecipeSetting
        actionId="dictationCleanup"
        sectionId="transcript-cleanup"
        searchEntry={getTranscriptCleanupSearchEntry()}
        enabled={voiceSettings.transcriptCleanupEnabled}
        onEnabledChange={(checked) => updateVoiceSettings({ transcriptCleanupEnabled: checked })}
        enableLabel={t('settings.voice.cleanup.enable', 'AI cleanup')}
        saveFailedMessage={t('settings.voice.cleanup.saveFailed', 'Could not save AI cleanup.')}
        note={t(
          'settings.voice.cleanup.modelNote',
          'Runs on this computer. To choose the model, add --model <id> to the extra arguments; otherwise the agent’s default model is used.'
        )}
        settings={settings}
        writeSourceControlAiSettings={writeSourceControlAiSettings}
      />
    </>
  )
}
