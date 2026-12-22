import { translate } from '@/i18n/i18n'
import { searchKeywords } from '../search/settings-search-keywords'
import {
  getRollingAgentTitleDescription,
  getRollingAgentTitleSearchKeywords,
  getRollingAgentTitleTitle
} from '../rolling-agent-title-copy'

export {
  getKeepScreenOnSearchEntry,
  KEEP_SCREEN_ON_SEARCH_ENTRY_ID
} from './behavior/keep-screen-on-copy'

export const AGENT_CREDENTIALS_SEARCH_ENTRY_ID = 'agent-credentials'

/** Settings search entry for rolling agent titles. */
export function getRollingAgentTitleSearchEntry() {
  return {
    title: getRollingAgentTitleTitle(),
    description: getRollingAgentTitleDescription(),
    keywords: getRollingAgentTitleSearchKeywords()
  }
}

/** Settings search entry for agent credential profiles; hidden where the desktop files are out of reach. */
export function getAgentCredentialsSearchEntry() {
  return {
    title: translate('components.AgentCredentialsSettings.title', 'Agent credentials'),
    id: AGENT_CREDENTIALS_SEARCH_ENTRY_ID,
    description: translate(
      'components.AgentCredentialsSettings.description',
      'Credential profiles Orca gives agents by project, such as gateway tokens.'
    ),
    keywords: searchKeywords([
      { key: 'components.AgentCredentialsSettings.keywordMcp', fallback: 'mcp', englishOnly: true },
      { key: 'components.AgentCredentialsSettings.keywordCredentials', fallback: 'credentials' },
      { key: 'components.AgentCredentialsSettings.keywordToken', fallback: 'token' },
      { key: 'components.AgentCredentialsSettings.keywordGateway', fallback: 'gateway' }
    ])
  }
}
