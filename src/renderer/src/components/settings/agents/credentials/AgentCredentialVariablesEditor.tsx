import { useEffect, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  SHARED_SERVICE_AGENTS,
  type AgentCredentialVariable
} from '../../../../../../shared/agent-credentials-types'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { useTranslate } from '@/i18n/use-translate'
import type { AgentCredentialsRun } from './AgentCredentialsSettings'

const AGENTS = ['claude', 'codex', 'cursor', 'opencode', 'opencode2'] as const

type DraftRow = AgentCredentialVariable & { key: number }

export function AgentCredentialVariablesEditor({
  variables,
  disabled,
  run
}: {
  variables: AgentCredentialVariable[]
  disabled: boolean
  run: AgentCredentialsRun
}): React.JSX.Element {
  const t = useTranslate()
  // Stable row keys: a removed row must not hand its inputs to the next one.
  const nextKey = useRef(0)
  const withKeys = (rows: AgentCredentialVariable[]): DraftRow[] =>
    rows.map((row) => ({ ...row, key: nextKey.current++ }))
  const [draft, setDraft] = useState(() => withKeys(variables))
  useEffect(() => setDraft(withKeys(variables)), [variables])
  const update = (key: number, patch: Partial<AgentCredentialVariable>): void =>
    setDraft((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  const saved = draft.map(({ key: _key, ...row }) => row)
  const changed = JSON.stringify(saved) !== JSON.stringify(variables)

  return (
    <div className="space-y-2">
      <div className="text-sm font-semibold">
        {t('components.AgentCredentialsSettings.variables', 'Managed variables')}
      </div>
      <p className="text-xs text-muted-foreground">
        {t(
          'components.AgentCredentialsSettings.sharedServiceHint',
          'Each variable belongs to one agent. OpenCode shares one background server between clients, so its variables are set only on OpenCode launched from Orca with its own server, never in a plain terminal or chat.'
        )}
      </p>
      {draft.map((row) => (
        <div key={row.key} className="flex items-center gap-2">
          <Input
            value={row.variable}
            onChange={(event) =>
              update(row.key, { variable: event.target.value.toUpperCase().trim() })
            }
            aria-label={t('components.AgentCredentialsSettings.variableName', 'Variable name')}
            variant="code"
            className="h-8 w-64"
            disabled={disabled}
          />
          <Select
            value={row.agent}
            onValueChange={(agent) =>
              update(row.key, { agent, sharedService: SHARED_SERVICE_AGENTS.has(agent) })
            }
            disabled={disabled}
          >
            <SelectTrigger
              className="h-8 w-32"
              aria-label={t('components.AgentCredentialsSettings.agent', 'Agent')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AGENTS.map((agent) => (
                <SelectItem key={agent} value={agent}>
                  {agent}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {row.sharedService ? (
            <span className="text-xs text-muted-foreground">
              {t('components.AgentCredentialsSettings.sharedService', 'private server only')}
            </span>
          ) : null}
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={disabled}
            aria-label={t('components.AgentCredentialsSettings.removeVariable', 'Remove variable')}
            onClick={() => setDraft((rows) => rows.filter((other) => other.key !== row.key))}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => {
            const row = {
              variable: '',
              agent: 'claude',
              sharedService: false,
              key: nextKey.current++
            }
            setDraft((rows) => [...rows, row])
          }}
        >
          <Plus />
          {t('components.AgentCredentialsSettings.addVariable', 'Add variable')}
        </Button>
        {changed ? (
          <Button
            size="sm"
            disabled={disabled}
            onClick={() => void run(() => window.api.agentCredentials.setVariables(saved))}
          >
            {t('components.AgentCredentialsSettings.saveVariables', 'Save variables')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
