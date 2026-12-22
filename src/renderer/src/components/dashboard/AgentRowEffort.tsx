import { readAgentEffortLevel } from '../../../../shared/agent-launch/choices/agent-effort-level'
import { nativeChatSessionChoiceLabel } from '../../../../shared/native-chat/input/session-options/native-chat-session-option-labels'
import { sayNativeChatSessionOptionTranslated } from '@/components/native-chat/session/options/controls/native-chat-session-option-labels-text'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'

/** Reported effort, using the same labels as the session picker. */
export function AgentRowEffort({ effort }: { effort?: string }) {
  useUiLanguageRevision()
  const value = readAgentEffortLevel(effort)
  if (!value) {
    return null
  }
  const label =
    value === 'xhigh'
      ? sayNativeChatSessionOptionTranslated('xhighShort')
      : nativeChatSessionChoiceLabel(
          { value, label: value },
          sayNativeChatSessionOptionTranslated,
          'effort'
        )
  return (
    <span
      className="min-w-0 max-w-24 truncate font-mono text-3xs text-muted-foreground/70"
      title={label}
      data-agent-effort={value}
    >
      <span className="sr-only">{sayNativeChatSessionOptionTranslated('effort')}: </span>
      {label}
    </span>
  )
}
