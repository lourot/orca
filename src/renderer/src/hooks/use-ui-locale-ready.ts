import { useTranslation } from 'react-i18next'
import { isPluginUiLanguage } from '../../../shared/i18n/ui-language'
import { useAppStore } from '@/store'
import {
  usePluginLanguagePackStore,
  usePluginLanguagePacks
} from '@/store/plugins/localization/plugin-language-packs'
import { resolveUiLocale } from '@/i18n/supported-languages'

/**
 * True once i18n runs in the user's UI language with its strings loaded. A toast raised earlier
 * would keep English text for its whole lifetime, since toast copy is translated once at creation.
 */
export function useUiLocaleReady(): boolean {
  const uiLanguage = useAppStore((s) => s.settings?.uiLanguage ?? null)
  const pluginLanguagePacks = usePluginLanguagePacks()
  const pluginLanguagePacksLoaded = usePluginLanguagePackStore((s) => s.loaded)
  const { i18n } = useTranslation()
  const selectedPluginLanguage = pluginLanguagePacks.find((pack) => pack.id === uiLanguage)
  const targetLocale =
    uiLanguage === null || (isPluginUiLanguage(uiLanguage) && !pluginLanguagePacksLoaded)
      ? null
      : (selectedPluginLanguage?.resourceLanguage ??
        (isPluginUiLanguage(uiLanguage) ? 'en' : resolveUiLocale(uiLanguage)))
  return (
    targetLocale !== null &&
    i18n.language === targetLocale &&
    i18n.hasResourceBundle(targetLocale, 'translation')
  )
}
