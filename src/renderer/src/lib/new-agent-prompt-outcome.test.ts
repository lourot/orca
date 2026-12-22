// @vitest-environment happy-dom

import type * as LaunchErrors from '@/lib/agent-session/launch/structured-agent-session-launch-errors'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RuntimeMobileSessionTabsResult } from '../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type * as LaunchIntent from '@/lib/agent-session/launch/structured-agent-session-launch-intent'
import type { StructuredAgentSessionLaunchIntent } from '@/lib/agent-session/launch/structured-agent-session-launch-intent'

const mocks = vi.hoisted(() => ({
  callRuntimeRpc: vi.fn(),
  createIntent: vi.fn(),
  launch: vi.fn()
}))

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }))

const launchErrorMocks = vi.hoisted(() => {
  class StructuredAgentSessionCreateRefusalError extends Error {}
  return { StructuredAgentSessionCreateRefusalError }
})

vi.mock('@/lib/agent-session/launch/structured-agent-session-launch-errors', async () => ({
  ...(await vi.importActual<typeof LaunchErrors>(
    '@/lib/agent-session/launch/structured-agent-session-launch-errors'
  )),
  ...launchErrorMocks
}))

vi.mock('@/lib/agent-session/launch/structured-agent-session-launch-create-call', () => ({
  launchStructuredAgentSession: mocks.launch
}))

vi.mock('@/lib/agent-session/launch/structured-agent-session-launch-intent', async () => ({
  ...(await vi.importActual<typeof LaunchIntent>(
    '@/lib/agent-session/launch/structured-agent-session-launch-intent'
  )),
  createStructuredAgentSessionLaunchIntent: mocks.createIntent,
  retryStructuredAgentSessionLaunchIntent: (intent: unknown) => intent,
  restoreStructuredAgentSessionLaunchIntent: vi.fn()
}))

vi.mock('@/runtime/local-structured-session-tabs-sync/inventory-refresh', () => ({
  refreshLocalStructuredSessionTabs: vi.fn()
}))

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({
  callRuntimeRpc: mocks.callRuntimeRpc,
  ensureRuntimeEnvironmentCompatible: vi.fn(async () => undefined)
}))

vi.mock('@/runtime/native-chat/requests/structured-agent-session-call', () => ({
  callStructuredAgentSession: (target: unknown, method: string, params?: unknown) =>
    mocks.callRuntimeRpc(target, method, params)
}))

vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      unifiedTabsByWorktree: {},
      seedNativeChatLaunchDraft: vi.fn(),
      clearNativeChatLaunchDraft: vi.fn()
    }),
    subscribe: () => () => undefined
  }
}))

vi.mock('@/i18n/i18n', () => ({ translate: (_key: string, fallback: string) => fallback }))

vi.mock('@/lib/agent-catalog/agent-catalog', () => ({
  getAgentLabel: () => 'Codex',
  getAgentCatalog: () => [{ id: 'codex', label: 'Codex' }]
}))

import { StructuredAgentSessionCreateRefusalError } from '@/lib/agent-session/launch/structured-agent-session-launch-errors'
import { refreshLocalStructuredSessionTabs } from '@/runtime/local-structured-session-tabs-sync/inventory-refresh'
import { resetStructuredAgentSessionSendsForTests } from '@/components/native-chat/session/structured/delivery/structured-agent-session-message-sender'
import { clearNativeChatComposerDraftsForTests } from '@/components/native-chat/drafts/native-chat-draft-reset'
import {
  cancelStructuredAgentLaunch,
  retryStructuredAgentSessionLaunch,
  startStructuredAgentLaunch
} from './agent-session/launch/structured-agent-session-launch'
import {
  getStructuredAgentSessionLaunchLifecycle,
  resetStructuredAgentLaunchRegistryForTests
} from './agent-session/launch/structured-agent-session-launch-registry'
import { resetStructuredAgentLaunchPersistenceForTests } from './agent-session/launch/structured-agent-session-launch-persistence'
import { holdNotesForSend, isNoteInFlight } from '../components/notes/delivery/notes-send-in-flight'
import { newAgentPromptOutcome } from './agent-session/launch/prompt/new-agent-prompt-outcome'
import type { StructuredPromptDeliveryResult } from './agent-session/launch/structured-agent-session-launch-callers'

const WORKTREE_ID = 'wt-notes-new-agent'
const NOTES = 'review notes'

function launchIntent(sessionId: string): StructuredAgentSessionLaunchIntent {
  return {
    worktreeId: WORKTREE_ID,
    sessionId,
    executionHostId: 'local',
    target: { kind: 'local' },
    agent: 'codex',
    params: {
      envelope: {
        sessionId,
        clientOperationId: `operation-${sessionId}`,
        expectedRuntimeFence: null,
        payloadFingerprint: `fingerprint-${sessionId}`
      },
      worktree: `id:${WORKTREE_ID}`,
      agent: 'codex'
    }
  }
}

function published(sessionId: string): RuntimeMobileSessionTabsResult {
  return {
    worktree: WORKTREE_ID,
    publicationEpoch: 'epoch-1',
    snapshotVersion: 1,
    activeGroupId: null,
    activeTabId: null,
    activeTabType: null,
    tabs: [
      {
        type: 'agent-session',
        id: 'tab-1',
        title: 'Codex',
        sessionId,
        agent: 'codex',
        isActive: false
      }
    ]
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve()
  }
}

const chat = launchIntent('session-notes')

function sendNotesToNewAgent() {
  const onDelivered = vi.fn()
  const launch = startStructuredAgentLaunch(WORKTREE_ID, 'codex', {
    requestId: 'request-1',
    prompt: NOTES,
    promptDelivery: 'submit-after-ready',
    promptKeptByCaller: true
  })
  holdNotesForSend(
    ['note-a'],
    newAgentPromptOutcome({ delivery: launch.promptDeliveryResult! }),
    onDelivered
  )
  return { launch, onDelivered }
}

function sentMessages(): unknown[] {
  return mocks.callRuntimeRpc.mock.calls.filter(([, method]) => method === 'agentSession.send')
}

async function failTheStart(): Promise<void> {
  await settle()
  expect(getStructuredAgentSessionLaunchLifecycle(WORKTREE_ID, chat.sessionId)).toBe('failed')
}

describe('notes sent to a new agent', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    resetStructuredAgentLaunchPersistenceForTests()
    resetStructuredAgentLaunchRegistryForTests()
    resetStructuredAgentSessionSendsForTests()
    clearNativeChatComposerDraftsForTests()
    mocks.createIntent.mockReturnValue(chat)
    vi.mocked(refreshLocalStructuredSessionTabs).mockResolvedValue([published(chat.sessionId)])
    mocks.callRuntimeRpc.mockResolvedValue({
      ok: true,
      value: { submission: { dispatchState: 'accepted' } }
    })
  })

  it.each<[string, StructuredPromptDeliveryResult, boolean, boolean]>([
    ['blind paste', { delivered: true, failureNotified: false, unconfirmed: true }, false, true],
    [
      'composer draft',
      { delivered: false, failureNotified: false, unconfirmed: true, inComposer: true },
      true,
      false
    ],
    [
      'recipient owns the notes',
      { delivered: false, failureNotified: false, unconfirmed: true, recipientOwned: true },
      true,
      false
    ],
    ['confirmed paste', { delivered: true, failureNotified: false }, true, false],
    [
      'failure already reported',
      { delivered: false, failureNotified: true, unconfirmed: true },
      false,
      false
    ]
  ])('settles delivery for %s', async (_label, result, delivered, shouldNotify) => {
    const outcome = newAgentPromptOutcome({ delivery: Promise.resolve(result) })

    await expect(outcome).resolves.toEqual(
      shouldNotify
        ? { delivered, failure: { status: 'unconfirmed', code: 'runtime-unverifiable' } }
        : { delivered }
    )
  })

  it("are not sent again by that chat's Retry", async () => {
    mocks.launch.mockRejectedValueOnce(new StructuredAgentSessionCreateRefusalError('unsupported'))
    sendNotesToNewAgent()
    await failTheStart()
    mocks.launch.mockResolvedValue({ sessionId: chat.sessionId, fence: 1 })

    expect(retryStructuredAgentSessionLaunch(WORKTREE_ID, chat.sessionId)).toBe(true)
    await settle()

    expect(sentMessages()).toHaveLength(0)
  })

  it('come back when a chat still starting is closed, without waiting on its create', async () => {
    mocks.launch.mockImplementation(() => new Promise(() => undefined))
    const { onDelivered } = sendNotesToNewAgent()

    cancelStructuredAgentLaunch(WORKTREE_ID, chat.sessionId)
    await settle()

    expect(isNoteInFlight('note-a')).toBe(false)
    expect(onDelivered).not.toHaveBeenCalled()
  })
})
