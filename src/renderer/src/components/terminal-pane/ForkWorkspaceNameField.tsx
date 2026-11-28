import { useId, type Ref } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { translate } from '@/i18n/i18n'

export function ForkWorkspaceNameField({
  inputRef,
  name,
  disabled,
  onNameChange
}: {
  inputRef: Ref<HTMLInputElement>
  name: string
  disabled: boolean
  onNameChange: (name: string) => void
}): React.JSX.Element {
  const id = useId()
  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <Label htmlFor={id}>
          {translate('components.terminal.fork.name', 'Fork name (optional)')}
        </Label>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {translate(
            'components.terminal.fork.nameHint',
            'Orca uses this name for the workspace and its Git branch. Leave blank for an automatic name.'
          )}
        </p>
      </div>
      <Input
        id={id}
        ref={inputRef}
        aria-describedby={`${id}-hint`}
        value={name}
        onChange={(event) => onNameChange(event.target.value)}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
      />
    </div>
  )
}
