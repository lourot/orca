import type { ManagedPane } from '@/lib/pane-manager/pane-manager'
import { findActiveRuntimeTerminal } from '@/lib/active-agent-note-target'
import { getTerminalAgentSendReadiness } from '@/lib/active-agent-terminal-send-readiness'
import { getShortcutPlatform } from '@/lib/shortcut-platform'
import { findAgentPaneWorktreeId } from '@/store/slices/agent-status/agent-status-pane-key-tab-binding'
import { makePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { runtimeTargetForOwnerEnvironment } from '@/runtime/runtime-client-target'
import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { getRuntimeEnvironmentRevision } from '@/runtime/runtime-environment-revision'
import { useAppStore } from '@/store'
import type { RuntimeTerminalSend } from '../../../../shared/runtime-types'
import { AGENT_PROMPT_POST_PASTE_SUBMIT_DELAY_MS } from '../../../../shared/agent-launch/startup/agent-prompt-injection'
import { readTerminalSendAcknowledgment } from '../../../../shared/terminal/pty/lifecycle/terminal-send-acknowledgment'
import type { DictationTerminalSendTarget } from '../dictation/dictation-terminal-send-target'
import { terminalDictationText } from '../dictation/dictation-agent-disclaimer'
import type { PtyTransport } from './pty-transport-types'
import { isTerminalPanePasteTargetCurrent } from './terminal-paste-target-state'
import { resolveTerminalInputHostPlatform } from './terminal-input-host-platform'
import {
  resolveTerminalPasteRuntime,
  resolveTerminalPasteRuntimeEnvironmentId
} from './terminal-paste-runtime'
import { resolveProtectedMultilinePasteOptionsForPane } from './terminal-agent-paste-bracketing'
import { planTerminalPasteWithYield } from './terminal-paste-coordinator'
import { executeTerminalPastePlan } from './terminal-paste-executor'
import { recordTerminalUserInputForLeaf } from './terminal-input-activity'
import { parseRemoteRuntimePtyId } from '../../../../shared/remote-runtime/remote-runtime-pty-id'
import { subscribeToTerminalInputData } from './terminal-user-input-signal'
import { isPassiveTerminalInputReport } from './terminal-passive-input-report'

type DictationPane = Pick<ManagedPane, 'id' | 'leafId' | 'container'> & {
  terminal: Pick<ManagedPane['terminal'], 'onData'> & {
    modes: Pick<ManagedPane['terminal']['modes'], 'bracketedPasteMode'>
  }
}
type DictationTransport = Pick<PtyTransport, 'getPtyId' | 'isConnected' | 'getConnectionId'> &
  Partial<
    Pick<
      PtyTransport,
      | 'getExecutionHostId'
      | 'getLocalSessionMetadata'
      | 'getRemotePlatform'
      | 'getRuntimeEnvironmentId'
    >
  >

/** Captures an agent pane and its owner before any asynchronous host lookup. */
export async function captureTerminalDictationSend({
  tabId,
  paneId,
  getManager,
  getPaneTransports
}: {
  tabId: string
  paneId: number
  getManager: () => { getPanes: () => readonly DictationPane[] } | null
  getPaneTransports: () => ReadonlyMap<number, DictationTransport>
}): Promise<DictationTerminalSendTarget | null> {
  const state = useAppStore.getState()
  const pane = getManager()
    ?.getPanes()
    .find((candidate) => candidate.id === paneId)
  if (!pane) {
    return null
  }
  // A floating pane can own dictation while the main window points at another workspace.
  const worktreeId = findAgentPaneWorktreeId(state, makePaneKey(tabId, pane.leafId))
  if (!worktreeId) {
    return null
  }
  const transport = getPaneTransports().get(paneId)
  const ptyId = transport?.getPtyId() ?? null
  if (!ptyId || !transport) {
    return null
  }
  const runtimeTarget = runtimeTargetForOwnerEnvironment(
    resolveTerminalPasteRuntimeEnvironmentId(state, worktreeId, transport)
  )
  const pairingRevision =
    runtimeTarget.kind === 'environment'
      ? getRuntimeEnvironmentRevision(runtimeTarget.environmentId)
      : undefined
  const isCurrent = (): boolean =>
    (runtimeTarget.kind !== 'environment' ||
      getRuntimeEnvironmentRevision(runtimeTarget.environmentId) === pairingRevision) &&
    isTerminalPanePasteTargetCurrent({
      manager: getManager(),
      paneTransports: getPaneTransports(),
      paneId,
      leafId: pane.leafId,
      transport,
      ptyId
    })
  const terminal = await findActiveRuntimeTerminal(
    runtimeTarget,
    worktreeId,
    { tabId, leafId: pane.leafId },
    3000,
    {
      expectedEnvironmentPairingRevision: pairingRevision
    }
  )
  if (!terminal || !isCurrent()) {
    return null
  }
  const remotePty = parseRemoteRuntimePtyId(ptyId)
  if (remotePty ? remotePty.handle !== terminal.handle : terminal.ptyId !== ptyId) {
    return null
  }
  const readiness = await getTerminalAgentSendReadiness(runtimeTarget, terminal.handle, {
    allowLegacyFallback: false
  })
  if (readiness.status !== 'sendable' || !isCurrent()) {
    return null
  }

  const send = async (
    input: { text: string } | { enter: true },
    beforeSend: () => void,
    signal?: AbortSignal
  ): Promise<boolean> => {
    if (!isCurrent()) {
      return false
    }
    const result = await callRuntimeRpc<{ send: RuntimeTerminalSend }>(
      runtimeTarget,
      'terminal.send',
      {
        terminal: terminal.handle,
        ...input,
        requireAgentStatus: 'sendable',
        requireWriteSettlement: true,
        client: { id: 'orca-desktop', type: 'desktop' }
      },
      {
        timeoutMs: 15000,
        signal,
        expectedEnvironmentPairingRevision: pairingRevision,
        beforeSend: () => {
          if (!isCurrent()) {
            throw new Error('Dictation target changed')
          }
          beforeSend()
        }
      }
    )
    const acknowledgment = readTerminalSendAcknowledgment(result)
    if (acknowledgment === 'unverifiable') {
      throw new Error('Dictation delivery acknowledgment unavailable')
    }
    if (acknowledgment === 'accepted') {
      recordTerminalUserInputForLeaf(tabId, pane.leafId)
    }
    return acknowledgment === 'accepted'
  }

  return {
    contains: (element) =>
      element instanceof Element &&
      element.classList.contains('xterm-helper-textarea') &&
      pane.container.contains(element),
    isCurrent,
    watchUserInput: (listener) => {
      const subscription = subscribeToTerminalInputData(pane.terminal, (data, wasUserInput) => {
        // xterm marks mouse hover as user input even though it does not edit the draft.
        if (wasUserInput && !isPassiveTerminalInputReport(data)) {
          listener()
        }
      })
      return () => subscription.dispose()
    },
    deliver: async (text, agentText, control) => {
      let pasted = false
      let attempted = false
      let submitted = false
      try {
        const currentState = useAppStore.getState()
        const platform = getShortcutPlatform()
        const hostPlatform = resolveTerminalInputHostPlatform({
          clientPlatform: platform,
          state: currentState,
          worktreeId,
          transport
        })
        const options = resolveProtectedMultilinePasteOptionsForPane({
          isWindowsClient: platform === 'win32',
          hostPlatform,
          agentStatusByPaneKey: currentState.agentStatusByPaneKey,
          paneForegroundAgentByPaneKey: currentState.paneForegroundAgentByPaneKey,
          tabId,
          leafId: pane.leafId
        })
        const plan = await planTerminalPasteWithYield({
          text: terminalDictationText(
            text,
            agentText,
            pane.terminal.modes.bracketedPasteMode || options !== undefined
          ),
          source: 'programmatic',
          target: {
            kind: 'terminal',
            paneId,
            leafId: pane.leafId,
            ptyId,
            runtime: resolveTerminalPasteRuntime({ platform, ptyId, transport })
          },
          terminalBracketedPasteMode: pane.terminal.modes.bracketedPasteMode,
          ...options,
          // Small prompts need the same acknowledged writer as chunked prompts before Enter.
          maxDirectBytes: 0
        })
        const result = await executeTerminalPastePlan(plan, {
          pasteText: () => {
            throw new Error('Dictation send requires acknowledged paste')
          },
          writePty: async (data, signal) => {
            if (signal?.aborted) {
              return false
            }
            return await send(
              { text: data },
              () => {
                attempted = true
              },
              signal
            )
          },
          isTargetCurrent: isCurrent,
          canContinue: isCurrent,
          afterPaste: async () => {
            pasted = true
            await new Promise<void>((resolve) =>
              setTimeout(resolve, AGENT_PROMPT_POST_PASTE_SUBMIT_DELAY_MS)
            )
            if (!control.shouldSubmit() || !isCurrent()) {
              return
            }
            submitted = await send({ enter: true }, () => {
              if (!control.shouldSubmit()) {
                throw new Error('Dictation send cancelled')
              }
              control.onSubmitting()
            })
          }
        })
        return submitted ? 'sent' : result.status === 'pasted' ? 'pasted' : 'undelivered'
      } catch {
        if (pasted && !control.shouldSubmit()) {
          return 'pasted'
        }
        // An unknown write result cannot safely be retried or pasted a second time.
        return attempted || pasted ? 'unconfirmed' : 'undelivered'
      }
    }
  }
}
