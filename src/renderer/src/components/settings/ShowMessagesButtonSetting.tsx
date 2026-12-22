import type React from 'react'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { translate } from '@/i18n/i18n'
import { SearchableSetting } from './section-layout/SearchableSetting'
import type { SettingsSearchEntry } from './search/settings-search'
import { SettingsSwitchRow } from './form-controls/SettingsFormControls'

type SidebarButtonSettingProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  searchEntry: SettingsSearchEntry | undefined
}

/** A default-on sidebar shortcut toggle, so a button hidden from its context menu can come back. */
function ShowSidebarButtonSetting({
  settingKey,
  label,
  fallbackKeywords,
  settings,
  updateSettings,
  searchEntry
}: SidebarButtonSettingProps & {
  settingKey: 'showMessagesButton' | 'showBrowserTabsButton'
  label: string
  fallbackKeywords: string[]
}): React.JSX.Element {
  const shown = settings[settingKey] !== false
  return (
    <SearchableSetting
      title={label}
      description={searchEntry?.description}
      keywords={searchEntry?.keywords ?? fallbackKeywords}
    >
      <SettingsSwitchRow
        label={label}
        checked={shown}
        onChange={() => updateSettings({ [settingKey]: !shown })}
      />
    </SearchableSetting>
  )
}

/** Brings back the sidebar's Messages button after it was hidden from its context menu. */
export function ShowMessagesButtonSetting(props: SidebarButtonSettingProps): React.JSX.Element {
  return (
    <ShowSidebarButtonSetting
      {...props}
      settingKey="showMessagesButton"
      label={translate(
        'auto.components.settings.AppearancePane.showMessagesButton',
        'Show Messages Button'
      )}
      fallbackKeywords={['messages', 'agents', 'sidebar']}
    />
  )
}

/** Brings back the sidebar's Browser button after it was hidden from its context menu. */
export function ShowBrowserTabsButtonSetting(props: SidebarButtonSettingProps): React.JSX.Element {
  return (
    <ShowSidebarButtonSetting
      {...props}
      settingKey="showBrowserTabsButton"
      label={translate(
        'auto.components.settings.AppearancePane.showBrowserTabsButton',
        'Show Browser Button'
      )}
      fallbackKeywords={['browser', 'tabs', 'local files', 'sidebar']}
    />
  )
}
