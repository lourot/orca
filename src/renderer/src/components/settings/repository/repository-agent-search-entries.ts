import type { SettingsSearchEntry } from '../search/settings-search'
import type { Translate } from '@/i18n/use-translate'
import { getRepositoryAgentTrustSearchEntry } from './RepositoryAgentTrustSection'
import { getRepositoryAgentCredentialsSearchEntry } from './RepositoryAgentCredentialsSection'

/** Search entries of the repository pane's agent rows, in display order. */
export function getRepositoryAgentSearchEntries(t: Translate): SettingsSearchEntry[] {
  return [getRepositoryAgentTrustSearchEntry(), getRepositoryAgentCredentialsSearchEntry(t)]
}
