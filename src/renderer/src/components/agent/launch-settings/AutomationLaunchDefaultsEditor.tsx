import { useId, useState } from 'react'
import { Input } from '../../ui/input'
import { useTranslate } from '@/i18n/use-translate'
import type {
  AgentChoicePatch,
  AgentModelOptionChoices
} from '../../../../../shared/agent-launch/choices/agent-launch-choices'
import { getAgentSessionOptionLaunchCatalog } from '../../../../../shared/agent-session/options/agent-session-option-catalog'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import { AgentChoiceFields } from './AgentChoiceControls'
import { useAgentLaunchFieldWrite } from './use-agent-launch-field-write'
import { sourceControlActionAgentPicksModel } from '../../../../../shared/source-control/ai/recipes/source-control-action-options'

/** The host's model and effort for fresh automation sessions of one agent. */
export function AutomationLaunchDefaultsEditor({
  agent,
  label,
  choices,
  save
}: {
  agent: TuiAgent
  label: string
  choices: AgentModelOptionChoices | undefined
  save: (patch: AgentChoicePatch) => Promise<void>
}): React.JSX.Element | null {
  const t = useTranslate()
  const listId = useId()
  const saved = choices?.model ?? ''
  const [draft, setDraft] = useState<string | null>(null)
  const { pending, write } = useAgentLaunchFieldWrite()
  const text = draft ?? saved
  // Free text: the seeded catalog lags the models a host's CLI actually offers.
  const suggestions = getAgentSessionOptionLaunchCatalog(agent)?.models.map((model) => model.id)
  if (!sourceControlActionAgentPicksModel(agent)) {
    return null
  }
  const commitModel = (): void => {
    const model = text.trim()
    if (model === saved) {
      setDraft(null)
      return
    }
    write(
      JSON.stringify(['model', model]),
      () => save({ model: model || null }),
      () => setDraft((current) => (current === text ? null : current))
    )
  }
  return (
    <div className="mt-3 flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">
          {t('settings.agents.automationDefaults.model', 'Automation model')}
        </span>
        <Input
          value={text}
          readOnly={pending}
          list={listId}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commitModel}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur()
            }
            if (event.key === 'Escape') {
              setDraft(null)
              event.currentTarget.blur()
            }
          }}
          placeholder={t('settings.agents.automationDefaults.modelPlaceholder', 'Agent default')}
          aria-label={t(
            'settings.agents.automationDefaults.modelLabel',
            '{{agent}} automation model',
            {
              agent: label
            }
          )}
          spellCheck={false}
          variant="code"
          className="h-7"
        />
        <datalist id={listId}>
          {suggestions?.map((id) => (
            <option key={id} value={id} />
          ))}
        </datalist>
      </div>
      {saved ? (
        <AgentChoiceFields
          agent={agent}
          value={choices}
          disabled={pending}
          layout="rows"
          optionIds={['effort']}
          hideModel
          onSelect={(patch) => write(JSON.stringify(['options', patch.options]), () => save(patch))}
        />
      ) : null}
      <p className="text-[11px] text-muted-foreground">
        {t(
          'settings.agents.automationDefaults.hint',
          'New automation sessions use this model and effort unless the automation picks its own. Reused sessions and interactive launches are unchanged.'
        )}
      </p>
    </div>
  )
}
