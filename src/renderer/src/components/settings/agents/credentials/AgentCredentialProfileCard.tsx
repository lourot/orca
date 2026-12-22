import { useState } from 'react'
import type {
  AgentCredentialProfileView,
  AgentCredentialVariable
} from '../../../../../../shared/agent-credentials-types'
import { Badge } from '../../../ui/badge'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { useTranslate } from '@/i18n/use-translate'
import type { AgentCredentialsRun } from './AgentCredentialsSettings'

function ValueRow({
  profileId,
  variable,
  isSet,
  disabled,
  run
}: {
  profileId: string
  variable: string
  isSet: boolean
  disabled: boolean
  run: AgentCredentialsRun
}): React.JSX.Element {
  const t = useTranslate()
  // Write-only: the stored value never comes back to the renderer.
  const [value, setValue] = useState('')
  return (
    <div className="flex items-center gap-2">
      <span className="w-64 truncate font-mono text-xs">{variable}</span>
      <Badge variant={isSet ? 'secondary' : 'outline'}>
        {isSet
          ? t('components.AgentCredentialsSettings.set', 'set')
          : t('components.AgentCredentialsSettings.notSet', 'not set')}
      </Badge>
      <Input
        type="password"
        autoComplete="off"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-label={variable}
        className="h-8 w-56"
        disabled={disabled}
      />
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || !value}
        onClick={() =>
          void run(() => window.api.agentCredentials.setValue(profileId, variable, value)).then(
            (ok) => ok && setValue('')
          )
        }
      >
        {isSet
          ? t('components.AgentCredentialsSettings.replace', 'Replace')
          : t('components.AgentCredentialsSettings.setValue', 'Set')}
      </Button>
      {isSet ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={disabled}
          onClick={() =>
            void run(() => window.api.agentCredentials.setValue(profileId, variable, null))
          }
        >
          {t('components.AgentCredentialsSettings.clear', 'Clear')}
        </Button>
      ) : null}
    </div>
  )
}

export function AgentCredentialProfileCard({
  profile,
  variables,
  boundRepoCount,
  disabled,
  run
}: {
  profile: AgentCredentialProfileView
  variables: AgentCredentialVariable[]
  boundRepoCount: number
  disabled: boolean
  run: AgentCredentialsRun
}): React.JSX.Element {
  const t = useTranslate()
  const [name, setName] = useState(profile.name)
  const [description, setDescription] = useState(profile.description)
  const changed = name !== profile.name || description !== profile.description
  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <div className="flex items-center gap-2">
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label={t('components.AgentCredentialsSettings.profileName', 'Profile name')}
          className="h-8 w-56"
          disabled={disabled}
        />
        <Input
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder={t(
            'components.AgentCredentialsSettings.profileDescription',
            'What this profile can reach'
          )}
          aria-label={t('components.AgentCredentialsSettings.descriptionLabel', 'Description')}
          className="h-8 flex-1"
          disabled={disabled}
        />
        {changed ? (
          <Button
            size="sm"
            disabled={disabled || !name.trim()}
            onClick={() =>
              void run(() =>
                window.api.agentCredentials.saveProfile({ id: profile.id, name, description })
              )
            }
          >
            {t('components.AgentCredentialsSettings.save', 'Save')}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          disabled={disabled}
          onClick={() => void run(() => window.api.agentCredentials.removeProfile(profile.id))}
        >
          {t('components.AgentCredentialsSettings.removeProfile', 'Remove')}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {t(
          'components.AgentCredentialsSettings.boundProjects',
          'Used by {{n}} projects. Choose a project’s profile in its project settings.',
          { n: boundRepoCount }
        )}
      </p>
      {variables.map(({ variable }) => (
        <ValueRow
          key={variable}
          profileId={profile.id}
          variable={variable}
          isSet={profile.valuesSet.includes(variable)}
          disabled={disabled}
          run={run}
        />
      ))}
    </div>
  )
}

export function AgentCredentialNewProfile({
  disabled,
  run
}: {
  disabled: boolean
  run: AgentCredentialsRun
}): React.JSX.Element {
  const t = useTranslate()
  const [name, setName] = useState('')
  return (
    <div className="flex items-center gap-2">
      <Input
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder={t('components.AgentCredentialsSettings.newProfile', 'New profile name')}
        aria-label={t('components.AgentCredentialsSettings.newProfile', 'New profile name')}
        className="h-8 w-56"
        disabled={disabled}
      />
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || !name.trim()}
        onClick={() =>
          void run(() => window.api.agentCredentials.saveProfile({ name, description: '' })).then(
            (ok) => ok && setName('')
          )
        }
      >
        {t('components.AgentCredentialsSettings.addProfile', 'Add profile')}
      </Button>
    </div>
  )
}
