import '../../dispatch/testing/unused-default-rpc-methods.test-fixture'
import { beforeEach, expect, it, vi } from 'vitest'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import { RpcDispatcher } from '../../dispatcher'
import { SETTINGS_CLI_METHODS } from './settings-cli-methods'
import {
  applyHostSettingsUpdate,
  readHostSettings
} from '../../../../settings-cli/settings-cli-host'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'
import type { RpcDispatchStreamingOptions } from '../../dispatch/dispatcher-stream-options'
import { requestOwnerApproval } from '../../../../owner-approval/owner-approval'

vi.mock('../../../../settings-cli/settings-cli-host', () => ({
  readHostSettings: vi.fn(),
  applyHostSettingsUpdate: vi.fn()
}))
vi.mock('../../../../owner-approval/owner-approval', () => ({ requestOwnerApproval: vi.fn() }))
vi.mock('../../../../i18n/main-i18n', () => ({
  translateMain: (_key: string, fallback: string) => fallback
}))

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the dispatcher reads only getRuntimeId; settings come from the mocked host port.
const runtime = { getRuntimeId: () => 'host' } as unknown as OrcaRuntimeService
const dispatcher = new RpcDispatcher({ runtime, methods: SETTINGS_CLI_METHODS })

let stored: Record<string, unknown>

beforeEach(() => {
  stored = {
    terminalFontSize: 13,
    worktreeTagColors: { a: '#000000' },
    agentDefaultArgs: { claude: '' },
    workspaceDir: '/w'
  }
  vi.mocked(readHostSettings).mockImplementation(() =>
    Object.assign(getDefaultSettings('/home/alice'), stored)
  )
  vi.mocked(applyHostSettingsUpdate).mockReset()
  vi.mocked(requestOwnerApproval).mockReset()
  vi.mocked(applyHostSettingsUpdate).mockImplementation(async (update) => {
    stored = { ...stored, ...update }
  })
})

function setKey(
  params: Record<string, unknown>,
  options: RpcDispatchStreamingOptions = { caller: { kind: 'local-cli' } }
) {
  return dispatcher.dispatch(
    { id: 'r', authToken: 't', method: 'settings.setKey', params },
    options
  )
}

const ownerChange = { key: 'agentDefaultArgs', path: 'claude', value: '--permission-mode plan' }

it.each<[string, Record<string, unknown>, string, unknown]>([
  ['a write key', { key: 'terminalFontSize', value: 15 }, 'terminalFontSize', 15],
  [
    'one record entry, keeping the others',
    { key: 'worktreeTagColors', path: 'review', value: '#f59e0b' },
    'worktreeTagColors',
    { a: '#000000', review: '#f59e0b' }
  ],
  [
    'an unset record entry',
    { key: 'worktreeTagColors', path: 'a', unset: true },
    'worktreeTagColors',
    {}
  ],
  [
    'an unset key back to its default',
    { key: 'terminalFontSize', unset: true },
    'terminalFontSize',
    14
  ]
])('settings.setKey stores %s', async (_label, params, key, expected) => {
  expect(await setKey(params)).toMatchObject({ ok: true, result: { status: 'applied' } })
  expect(applyHostSettingsUpdate).toHaveBeenCalledTimes(1)
  expect(stored[key]).toEqual(expected)
  expect(requestOwnerApproval).not.toHaveBeenCalled()
})

it.each<[string, Record<string, unknown>]>([
  ['a value its schema rejects', { key: 'terminalFontSize', value: 500 }],
  ['a text value for a number', { key: 'terminalFontSize', value: 'big' }],
  ['an entry of a key that is not a record', { key: 'terminalFontSize', path: 'x', value: 1 }],
  ['a read-only key', { key: 'workspaceDir', value: '/elsewhere' }],
  [
    "upstream's paired-desktop-only key",
    { key: 'orchestrationCoordinatorApprovalsEnabled', value: true }
  ],
  ['a secret key', { key: 'httpProxyUrl', value: 'http://proxy' }],
  ['an unknown key', { key: 'noSuchSetting', value: 1 }]
])('settings.setKey refuses %s and stores nothing', async (_label, params) => {
  expect(await setKey(params)).toMatchObject({ ok: false, error: { code: 'invalid_argument' } })
  expect(applyHostSettingsUpdate).not.toHaveBeenCalled()
})

it('applies an owner key only after the owner approves', async () => {
  vi.mocked(requestOwnerApproval).mockResolvedValue('approved')
  expect(await setKey(ownerChange)).toMatchObject({ ok: true, result: { status: 'applied' } })
  expect(requestOwnerApproval).toHaveBeenCalledTimes(1)
  expect(stored.agentDefaultArgs).toEqual({ claude: '--permission-mode plan' })
})

it.each(['denied', 'unavailable', 'timed-out'] as const)(
  'leaves an owner key untouched when the owner answer is %s',
  async (answer) => {
    vi.mocked(requestOwnerApproval).mockResolvedValue(answer)
    expect(await setKey(ownerChange)).toMatchObject({ ok: true, result: { status: answer } })
    expect(applyHostSettingsUpdate).not.toHaveBeenCalled()
    expect(stored.agentDefaultArgs).toEqual({ claude: '' })
  }
)

it.each<[string, RpcDispatchStreamingOptions]>([
  ['desktop window', { caller: { kind: 'desktop' } }],
  ['paired device', { caller: { kind: 'paired-device', deviceId: 'd1' } }],
  ['plugin relaying the CLI', { caller: { kind: 'local-cli' }, plugin: { key: 'k', name: 'n' } }]
])('refuses an owner key from a %s caller before asking anyone', async (_label, options) => {
  vi.mocked(requestOwnerApproval).mockResolvedValue('approved')
  expect(await setKey(ownerChange, options)).toMatchObject({
    ok: false,
    error: { code: 'forbidden' }
  })
  expect(requestOwnerApproval).not.toHaveBeenCalled()
  expect(applyHostSettingsUpdate).not.toHaveBeenCalled()
})

it('refuses a second owner request while the owner is still answering the first', async () => {
  let answer: (value: 'approved') => void = () => {}
  vi.mocked(requestOwnerApproval).mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve
    })
  )
  const first = setKey(ownerChange)
  await vi.waitFor(() => expect(requestOwnerApproval).toHaveBeenCalledTimes(1))
  expect(await setKey({ key: 'terminalDefaultShell', value: '/bin/sh' })).toMatchObject({
    ok: true,
    result: { status: 'busy' }
  })
  answer('approved')
  expect(await first).toMatchObject({ ok: true, result: { status: 'applied' } })
  expect(requestOwnerApproval).toHaveBeenCalledTimes(1)
  expect(applyHostSettingsUpdate).toHaveBeenCalledTimes(1)
})
