import { defineMethod, notShared } from '../../core'
import {
  SettingsReadParams,
  SettingsSetKeyParams
} from '../../../../../shared/rpc-contract/settings-cli-params'
import type {
  SettingsReadResult,
  SettingsSetKeyResult
} from '../../../../../shared/settings-cli/settings-cli-types'
import { readHostSettings } from '../../../../settings-cli/settings-cli-host'
import { readSettingsForCli } from '../../../../settings-cli/settings-cli-read'
import { setSettingsKey } from '../../../../settings-cli/settings-cli-set-key'

export const SETTINGS_CLI_METHODS = [
  defineMethod({
    name: 'settings.read',
    ...notShared('workspace'),
    params: SettingsReadParams,
    /** This host's stored settings by CLI tier; secret values never leave as plain text. */
    handler: (params): SettingsReadResult => readSettingsForCli(readHostSettings(), params.keys)
  }),
  defineMethod({
    name: 'settings.setKey',
    ...notShared('settings-write'),
    params: SettingsSetKeyParams,
    /** Writes one key through the window's own write path; owner keys wait for the owner's approval. */
    handler: (params, context): Promise<SettingsSetKeyResult> => setSettingsKey(params, context)
  })
]
