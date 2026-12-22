import type { VoiceSettings } from '../../../../../shared/speech/speech-types'
import { useTranslate } from '@/i18n/use-translate'
import { SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { getMarkDictatedTextSearchEntry } from './voice-pane-search'

/** Wraps dictation bound for an agent in a note that it came from speech and may be misspelled. */
export function VoiceMarkDictatedTextSetting({
  voiceSettings,
  updateVoiceSettings
}: {
  voiceSettings: VoiceSettings
  updateVoiceSettings: (updates: Partial<VoiceSettings>) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <SearchableSetting {...getMarkDictatedTextSearchEntry()} id="mark-dictated-text">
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
    </SearchableSetting>
  )
}
