import { useEffect, useState } from 'react'
import type { AgentCredentialsSnapshot } from '../../../../../../shared/agent-credentials-types'
import { Button } from '../../../ui/button'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import { useTranslate } from '@/i18n/use-translate'
import { AgentCredentialVariablesEditor } from './AgentCredentialVariablesEditor'
import { AgentCredentialsReview } from './AgentCredentialsReview'
import { AgentCredentialProfileCard, AgentCredentialNewProfile } from './AgentCredentialProfileCard'

export type AgentCredentialsRun = (
  call: () => Promise<AgentCredentialsSnapshot>
) => Promise<boolean>

/** Host-owned credential profiles; edited only from this window, never over RPC or the CLI. */
export function AgentCredentialsSettings(): React.JSX.Element {
  const t = useTranslate()
  const [snapshot, setSnapshot] = useState<AgentCredentialsSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void window.api.agentCredentials
      .get()
      .then(setSnapshot)
      .catch((err: unknown) => setError(String(err)))
  }, [])

  const run: AgentCredentialsRun = async (call) => {
    setError(null)
    try {
      setSnapshot(await call())
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return false
    }
  }

  const status = snapshot?.status
  return (
    <SettingsGroup
      title={t('components.AgentCredentialsSettings.title', 'Agent credentials')}
      description={t(
        'components.AgentCredentialsSettings.longDescription',
        'Orca deletes these variables from every terminal and chat, then sets them only for local projects bound to a profile. With no variables, nothing changes. Changes apply to agent sessions started afterwards.'
      )}
    >
      {status === 'unavailable' ? (
        <p className="text-xs text-destructive">
          {t(
            'components.AgentCredentialsSettings.unavailable',
            'Protected secret storage is unavailable on this machine, so no agent gets credentials.'
          )}
        </p>
      ) : null}
      {status === 'unreadable' ? (
        <div className="space-y-2">
          <p className="text-xs text-destructive">
            {t(
              'components.AgentCredentialsSettings.unreadable',
              'Stored credentials cannot be read on this machine (for example after a restore). Reset them, then enter the values again.'
            )}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void run(() => window.api.agentCredentials.resetSecrets())}
          >
            {t('components.AgentCredentialsSettings.reset', 'Reset stored credentials')}
          </Button>
        </div>
      ) : null}
      {snapshot ? <AgentCredentialsReview snapshot={snapshot} run={run} /> : null}
      {snapshot ? (
        <>
          <AgentCredentialVariablesEditor
            variables={snapshot.variables}
            disabled={status !== 'ready'}
            run={run}
          />
          {snapshot.variables.length > 0 ? (
            <div className="space-y-3">
              {snapshot.profiles.map((profile) => (
                <AgentCredentialProfileCard
                  key={profile.id}
                  profile={profile}
                  variables={snapshot.variables}
                  boundRepoCount={
                    Object.values(snapshot.bindings).filter((id) => id === profile.id).length
                  }
                  disabled={status !== 'ready'}
                  run={run}
                />
              ))}
              <AgentCredentialNewProfile disabled={status !== 'ready'} run={run} />
            </div>
          ) : null}
        </>
      ) : null}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </SettingsGroup>
  )
}
