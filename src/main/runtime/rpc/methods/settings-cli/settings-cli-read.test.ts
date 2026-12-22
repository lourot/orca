import '../../dispatch/testing/unused-default-rpc-methods.test-fixture'
import { beforeEach, expect, it, vi } from 'vitest'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import { RpcDispatcher } from '../../dispatcher'
import { SETTINGS_CLI_METHODS } from './settings-cli-methods'
import { readHostSettings } from '../../../../settings-cli/settings-cli-host'
import { SETTINGS_KEY_POLICY } from '../../../../../shared/settings-cli/settings-key-policy'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'

vi.mock('../../../../settings-cli/settings-cli-host', () => ({ readHostSettings: vi.fn() }))

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the dispatcher reads only getRuntimeId; settings come from the mocked host port.
const runtime = { getRuntimeId: () => 'host' } as unknown as OrcaRuntimeService
const dispatcher = new RpcDispatcher({ runtime, methods: SETTINGS_CLI_METHODS })

const sentinel = (key: string) => `sentinel-${key}-value`

beforeEach(() => {
  // Every key holds a distinctive value, so any leak shows up in the serialized reply.
  vi.mocked(readHostSettings).mockReturnValue(
    Object.assign(
      getDefaultSettings('/home/alice'),
      Object.fromEntries(Object.keys(SETTINGS_KEY_POLICY).map((key) => [key, sentinel(key)]))
    )
  )
})

function read(params: { keys?: string[] }) {
  return dispatcher.dispatch(
    { id: 'r', authToken: 't', method: 'settings.read', params },
    { caller: { kind: 'local-cli' } }
  )
}

it('redacts secret settings and leaves internal ones out of settings.read', async () => {
  const response = await read({})
  expect(response).toMatchObject({ ok: true })
  const reply = JSON.stringify(response)
  for (const [key, policy] of Object.entries(SETTINGS_KEY_POLICY)) {
    if (policy.tier === 'secret' || policy.tier === 'internal') {
      expect(reply, key).not.toContain(sentinel(key))
    }
  }
  for (const key of ['httpProxyUrl', 'nodeDistMirrorUrl', 'opencodeSessionCookie']) {
    expect(response).toMatchObject({
      result: { values: { [key]: { configured: true } }, redacted: expect.arrayContaining([key]) }
    })
  }
  expect(response).toMatchObject({
    result: { values: { terminalFontSize: sentinel('terminalFontSize') } }
  })
})

it('refuses to read an internal setting by name', async () => {
  expect(await read({ keys: ['agentYoloDefaultsMigrated'] })).toMatchObject({
    ok: false,
    error: { code: 'invalid_argument' }
  })
})
