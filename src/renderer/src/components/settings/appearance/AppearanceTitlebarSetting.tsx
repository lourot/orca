import { useId } from 'react'
import type { GlobalSettings } from '../../../../../shared/global-settings-types'
import {
  DEFAULT_TITLEBAR_APP_NAME,
  TITLEBAR_APP_NAME_MAX_LENGTH
} from '../../../../../shared/titlebar-app-name'
import { translate } from '@/i18n/i18n'
import { DebouncedSettingsTextInput } from '../form-controls/DebouncedSettingsTextInput'
import { SettingsRow, SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { getTitlebarEntries } from './appearance-search'

type AppearanceTitlebarSettingProps = {
  settings: Pick<GlobalSettings, 'showTitlebarAppName' | 'titlebarAppName'>
  updateSettings: (updates: Partial<GlobalSettings>) => void
  isDesktopMac: boolean
}

export function AppearanceTitlebarSetting({
  settings,
  updateSettings,
  isDesktopMac
}: AppearanceTitlebarSettingProps): React.JSX.Element {
  const labelId = useId()
  const label = translate('auto.components.settings.AppearancePane.9868f39007', 'Titlebar App Name')
  const entry = getTitlebarEntries()[0]
  return (
    <SearchableSetting title={label} description={entry?.description} keywords={entry?.keywords}>
      <SettingsSwitchRow
        label={translate('menu.showTitlebarAppName', 'Show Titlebar App Name')}
        checked={settings.showTitlebarAppName}
        onChange={() => updateSettings({ showTitlebarAppName: !settings.showTitlebarAppName })}
      />
      {isDesktopMac ? (
        <SettingsRow
          label={label}
          labelId={labelId}
          description={translate(
            'settings.appearance.titlebarAppName.description',
            'Leave blank to use the default. The version is added automatically.'
          )}
          control={
            <DebouncedSettingsTextInput
              aria-labelledby={labelId}
              className="h-8 w-44"
              value={settings.titlebarAppName ?? ''}
              placeholder={DEFAULT_TITLEBAR_APP_NAME}
              maxLength={TITLEBAR_APP_NAME_MAX_LENGTH}
              commit={(titlebarAppName) => updateSettings({ titlebarAppName })}
            />
          }
        />
      ) : null}
    </SearchableSetting>
  )
}
