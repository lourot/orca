import { useEffect, useId, useState } from 'react'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { AgentCredentialsSnapshot } from '../../../../../shared/agent-credentials-types'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../../shared/execution-host/execution-host'
import { isFolderRepo } from '../../../../../shared/repository/repo-kind'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { searchKeywords } from '../search/settings-search-keywords'
import type { SettingsSearchEntry } from '../search/settings-search'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'

// Radix forbids empty item values.
const NO_ACCESS = '__no_agent_credentials__'

export function getRepositoryAgentCredentialsSearchEntry(
  t: Translate = translate
): SettingsSearchEntry {
  return {
    title: t('components.RepositoryAgentCredentialsSection.title', 'Agent credentials'),
    description: t(
      'components.RepositoryAgentCredentialsSection.description',
      'The credential profile Orca gives agents started in this project.'
    ),
    keywords: searchKeywords(
      [
        {
          key: 'components.RepositoryAgentCredentialsSection.keywordMcp',
          fallback: 'mcp',
          englishOnly: true
        },
        {
          key: 'components.RepositoryAgentCredentialsSection.keywordCredentials',
          fallback: 'credentials'
        },
        { key: 'components.RepositoryAgentCredentialsSection.keywordToken', fallback: 'token' },
        { key: 'components.RepositoryAgentCredentialsSection.keywordGateway', fallback: 'gateway' }
      ],
      t
    )
  }
}

export function RepositoryAgentCredentialsSection({
  repo,
  forceVisible = false
}: {
  repo: Repo
  forceVisible?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const labelId = useId()
  const [snapshot, setSnapshot] = useState<AgentCredentialsSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const local = !isFolderRepo(repo) && getRepoExecutionHostId(repo) === LOCAL_EXECUTION_HOST_ID

  useEffect(() => {
    let cancelled = false
    void window.api.agentCredentials
      .get()
      .then((next) => !cancelled && setSnapshot(next))
      .catch((err: unknown) => !cancelled && setError(String(err)))
    return () => {
      cancelled = true
    }
  }, [repo.id])

  if (!snapshot || snapshot.variables.length === 0) {
    return null
  }
  const entry = getRepositoryAgentCredentialsSearchEntry(t)
  const boundId = snapshot.bindings[repo.id] ?? null
  const bound = snapshot.profiles.find((profile) => profile.id === boundId) ?? null

  const choose = (value: string): void => {
    setError(null)
    window.api.agentCredentials
      .setRepoBinding(repo.id, value === NO_ACCESS ? null : value)
      .then(setSnapshot)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }

  return (
    <SearchableSetting
      title={entry.title}
      description={entry.description}
      keywords={[repo.displayName, ...(entry.keywords ?? [])]}
      className="space-y-3 py-3"
      forceVisible={forceVisible}
    >
      <div className="space-y-1">
        <div id={labelId} className="text-sm font-semibold">
          {entry.title}
        </div>
        <p className="text-xs text-muted-foreground">{entry.description}</p>
      </div>
      {!local ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'components.RepositoryAgentCredentialsSection.notAvailable',
            'Not available for folders and remote hosts: agents there get no credentials.'
          )}
        </p>
      ) : (
        <>
          <Select
            value={bound ? bound.id : NO_ACCESS}
            onValueChange={choose}
            disabled={snapshot.status !== 'ready'}
          >
            <SelectTrigger className="w-72" aria-labelledby={labelId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_ACCESS}>
                {t('components.RepositoryAgentCredentialsSection.noAccess', 'No credentials')}
              </SelectItem>
              {snapshot.profiles.map((profile) => (
                <SelectItem key={profile.id} value={profile.id}>
                  {profile.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {snapshot.status !== 'ready'
              ? t(
                  'components.RepositoryAgentCredentialsSection.notReady',
                  'Agent credentials need attention in Settings → Agent credentials; agents here get none until then.'
                )
              : bound
                ? `${bound.description ? `${bound.description} ` : ''}${t(
                    'components.RepositoryAgentCredentialsSection.sets',
                    'Sets:'
                  )} ${bound.valuesSet.join(', ') || '-'}`
                : t(
                    'components.RepositoryAgentCredentialsSection.none',
                    'Agents started here get no credentials.'
                  )}
          </p>
          <p className="text-xs text-muted-foreground">
            {t(
              'components.RepositoryAgentCredentialsSection.newSessions',
              'Applies to agent sessions started after the change.'
            )}
          </p>
        </>
      )}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </SearchableSetting>
  )
}
