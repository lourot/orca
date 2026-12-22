import type { OrderedAccountProvider } from '../agent-accounts/provider-account-order'

export type AutomaticAccountSwitching = boolean
export type AutomaticAccountSwitchProvider = OrderedAccountProvider | 'antigravity'
export type AccountCooldowns = Partial<
  Record<AutomaticAccountSwitchProvider, Record<string, number>>
>
export type AutomaticAccountSwitchHandledCuts = Partial<
  Record<AutomaticAccountSwitchProvider, string[]>
>
export type AutomaticAccountSwitchFloors = Partial<Record<AutomaticAccountSwitchProvider, number>>
export type AutomaticAccountSwitchSettings = {
  automaticAccountSwitching?: AutomaticAccountSwitching
  accountCooldowns?: AccountCooldowns
  automaticAccountSwitchHandledCuts?: AutomaticAccountSwitchHandledCuts
  // When a person last picked the host account or turned switching off; earlier quota stops never switch.
  automaticAccountSwitchFloors?: AutomaticAccountSwitchFloors
  // Read-only upgrade floor from pre-cooldown settings.json; never written.
  automaticAccountSwitchHistory?: Partial<
    Record<AutomaticAccountSwitchProvider, { through?: unknown }>
  >
}
