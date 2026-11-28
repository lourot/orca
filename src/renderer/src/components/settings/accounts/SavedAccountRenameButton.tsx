import { useId, useState } from 'react'
import { Pencil } from 'lucide-react'
import { Button } from '../../ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '../../ui/dialog'
import { Input } from '../../ui/input'
import { Label } from '../../ui/label'
import { translate } from '@/i18n/i18n'
import { renameSavedProviderAccount } from '@/runtime/runtime-provider-accounts-client'
import type { RuntimeClientTarget } from '../../../../../shared/runtime-client-target'
import {
  MANAGED_ACCOUNT_DISPLAY_NAME_MAX_LENGTH,
  normalizeManagedAccountDisplayName,
  type ManagedAccountNameProvider
} from '../../../../../shared/managed-account-display-names'

export function SavedAccountRenameButton({
  owner,
  provider,
  account,
  identity
}: {
  owner: RuntimeClientTarget
  provider: ManagedAccountNameProvider
  account: { id: string; displayName?: string }
  identity: string
}): React.JSX.Element {
  const fieldId = useId()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(): Promise<void> {
    if (saving) {
      return
    }
    setSaving(true)
    setError(null)
    try {
      normalizeManagedAccountDisplayName(draft)
      await renameSavedProviderAccount(owner, provider, {
        accountId: account.id,
        displayName: draft.trim()
      })
      setOpen(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving) {
          setDraft(account.displayName ?? '')
          setError(null)
          setOpen(next)
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="xs"
          aria-label={translate('accounts.names.renameAccount', 'Rename {{account}}', {
            account: account.displayName ?? identity
          })}
        >
          <Pencil />
          {translate('accounts.names.rename', 'Rename')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{translate('accounts.names.title', 'Rename saved account')}</DialogTitle>
          <DialogDescription>{identity}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <fieldset disabled={saving} className="space-y-2">
            <Label htmlFor={fieldId}>
              {translate('accounts.names.displayName', 'Display name')}
            </Label>
            <Input
              id={fieldId}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={MANAGED_ACCOUNT_DISPLAY_NAME_MAX_LENGTH}
              aria-invalid={!!error}
              aria-describedby={`${fieldId}-${error ? 'error' : 'help'}`}
            />
            <p id={`${fieldId}-help`} className="text-xs text-muted-foreground">
              {translate('accounts.names.blank', 'Leave blank to restore the default label.')}
            </p>
            {error ? (
              <p id={`${fieldId}-error`} role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </fieldset>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={saving} onClick={() => setOpen(false)}>
              {translate('accounts.names.cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {translate('accounts.names.save', 'Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
