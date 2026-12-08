import { OrcaRuntimeWithVisibleSnapshotPreview } from './terminal-visible-state'
import { TERMINAL_INTERACTIVE_WAIT_PROBE_TIMEOUT_MS } from '../wait/terminal-interactive-probe-budget'
import { withTimeout } from '../../../../shared/concurrency/promise-timeout-fallback'
import { showsClaudeDialog } from '../wait/claude-open-dialog-hold'
import { detectTerminalWaitBlockedReason } from '../wait/terminal-wait-detection'
import type { AgentStatusIpcPayload } from '../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import { selectFreshExplicitAgentStatusRow } from '../../workspaces/process-listing/runtime-hook-agent-row-selection'
import type { AgentStatusIpcPayload } from '../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { RuntimeTerminalRowMetadata } from '../../../../shared/terminal/runtime/runtime-terminal-contracts'
import {
  evaluateAntigravityDeliveryScreenHold,
  isAntigravityMailGuardTarget,
  type AntigravityDeliveryScreenHold
} from '../wait/antigravity-mail-screen-guard'
import { providerVisibleScreenHasComposerDraft } from '../input/agent-composer-draft-reader'

export type TrustedTerminalScreen = {
  lines: readonly string[]
  tailRows?: readonly RuntimeTerminalRowMetadata[]
}

/** A permission dialog open when the runtime went down is still open after reattach, since no input reached
 *  the pane meanwhile (#35962); its restored hook row stands until a current screen rules the dialog out. */
export abstract class OrcaRuntimeWithRestoredAgentDialogScreen extends OrcaRuntimeWithVisibleSnapshotPreview {
  protected abstract collectPaneKeysForPty(ptyId: string): Set<string>
  protected abstract getExistingTerminalHandlesForPtyId(ptyId: string): string[]

  /** Joins the PTY's live panes and restored receipts without borrowing another handle's status. */
  protected readHookRowJoinForPty(
    ptyId: string,
    handle?: string
  ): {
    handles: string[]
    paneKeys: Set<string>
    hookRows: readonly AgentStatusIpcPayload[]
  } | null {
    const pty = this.ptysById.get(ptyId)
    if (!pty) {
      return null
    }
    const paneKeys = this.collectPaneKeysForPty(ptyId)
    const handlePane = handle ? this.getPaneKeyForTerminalHandle(handle) : null
    if (handlePane) {
      paneKeys.add(handlePane)
    }
    const handles = this.getExistingTerminalHandlesForPtyId(ptyId)
    if (handle && !handles.includes(handle)) {
      handles.push(handle)
    }
    const readPane = this.getAgentStatusSnapshotForPaneFn
    const paneRows = readPane ? [...paneKeys].flatMap((key) => readPane(key)) : []
    const globalRows = handle || !readPane ? (this.getAgentStatusSnapshotFn?.() ?? []) : []
    return { handles, paneKeys, hookRows: [...new Set([...paneRows, ...globalRows])] }
  }

  /** The screen that can rule a restored dialog out right now without provider I/O; null when only a read can tell.
   *  A provider-preferred grid may hold only the bytes since reattach, so there only the provider's frame counts. */
  protected readCurrentTrustedScreen(ptyId: string): TrustedTerminalScreen | null {
    return this.providerSnapshotPreferredPtys.has(ptyId)
      ? this.readCurrentProviderVisibleState(ptyId)
      : this.readCaughtUpRuledScreen(ptyId)
  }

  /** Bounded async catch-up of the trusted screen before sending a sensitive keystroke like Enter.
   *  Never uses loadVisibleTerminalState's primary-screen empty fallback on provider-preferred PTYs. */
  protected async catchUpTrustedScreen(ptyId: string): Promise<void> {
    if (!this.providerSnapshotPreferredPtys.has(ptyId)) {
      const state = this.headlessTerminals.get(ptyId)
      if (
        state &&
        (state.outputSequence < this.getPtyOutputSequence(ptyId) ||
          this.headlessHydrationState.get(ptyId) === 'pending')
      ) {
        await withTimeout(
          state.writeChain.then(
            () => true,
            () => false
          ),
          TERMINAL_INTERACTIVE_WAIT_PROBE_TIMEOUT_MS,
          false
        )
      }
      return
    }
    if (!this.readCurrentProviderVisibleState(ptyId)) {
      await withTimeout(
        this.captureProviderVisibleState(ptyId),
        TERMINAL_INTERACTIVE_WAIT_PROBE_TIMEOUT_MS,
        null
      )
    }
  }

  /** Coalesced, non-blocking provider frame capture when waiting delivery is held on a reattached pane. */
  protected requestDeliveryProviderScreen(ptyId: string, onLanded: () => void): void {
    if (
      !this.isAntigravityMailGuardTarget(ptyId) ||
      !this.providerSnapshotPreferredPtys.has(ptyId) ||
      this.readCurrentProviderVisibleState(ptyId) ||
      this.deliveryProviderCaptureInFlight.has(ptyId)
    ) {
      return
    }
    const generation = this.getPtyLifecycleGeneration(ptyId)
    this.deliveryProviderCaptureInFlight.add(ptyId)
    void this.captureProviderVisibleState(ptyId)
      .then((frame) => {
        if (frame && this.getPtyLifecycleGeneration(ptyId) === generation) {
          onLanded()
        }
      })
      .catch(() => undefined)
      .finally(() => {
        this.deliveryProviderCaptureInFlight.delete(ptyId)
      })
  }

  protected isAntigravityMailGuardTarget(ptyId: string): boolean {
    const pty = this.ptysById.get(ptyId)
    return (
      !!pty &&
      isAntigravityMailGuardTarget({
        paneAgent: this.getPaneAgentForTuiIdle(ptyId),
        foregroundAgent: pty.foregroundAgent,
        title: pty.lastOscTitle ?? this.getTrackedDisplayTitleForPty(ptyId)
      })
    )
  }

  protected readAntigravityDeliveryScreenHold(ptyId: string): AntigravityDeliveryScreenHold {
    if (!this.isAntigravityMailGuardTarget(ptyId)) {
      return null
    }
    return evaluateAntigravityDeliveryScreenHold({
      screen: this.readCurrentTrustedScreen(ptyId),
      providerSnapshotPreferred: this.providerSnapshotPreferredPtys.has(ptyId),
      hydrationPending: this.headlessHydrationState.get(ptyId) === 'pending'
    })
  }

  protected providerScreenHasComposerDraft(ptyId: string): boolean {
    if (!this.providerSnapshotPreferredPtys.has(ptyId)) {
      return false
    }
    const isAntigravity = this.isAntigravityMailGuardTarget(ptyId)
    return providerVisibleScreenHasComposerDraft(
      this.readCurrentProviderVisibleState(ptyId),
      isAntigravity,
      isAntigravity || this.terminalRunFacts.readLastDrivingInputAt(ptyId) !== null
    )
  }

  private readCurrentDialogScreenWithoutRead(ptyId: string): readonly string[] | null {
    return this.readCurrentTrustedScreen(ptyId)?.lines ?? null
  }

  /** Only a caught-up screen painted without any dialog rules one out; a blank grid may be a seed in flight.
   *  Once ruled out it stays out: later output (a prompt's own echo) outdates the frame, not the answer. */
  protected screenMayHoldAgentDialog(ptyId: string): boolean {
    if (!this.restoredAgentDialogRuledOutPtys.has(ptyId)) {
      this.ruleOutRestoredAgentDialog(ptyId, this.readCurrentDialogScreenWithoutRead(ptyId))
    }
    return !this.restoredAgentDialogRuledOutPtys.has(ptyId)
  }

  /** Reads the screen a restored permission wait stands on (#35962); undefined when none stands. */
  protected refreshRestoredWait(handle: string, ptyId: string): Promise<void> | undefined {
    const join = this.readHookRowJoinForPty(ptyId, handle)
    const row = join
      ? selectFreshExplicitAgentStatusRow({
          ...join,
          screenMayHoldDialog: () => this.screenMayHoldAgentDialog(ptyId)
        })
      : null
    return row?.restoredUnconfirmed === true
      ? this.refreshRestoredAgentDialogScreen(ptyId)
      : undefined
  }

  /** Reads a screen no current frame covers, for an async boundary about to judge a restored wait. */
  private async refreshRestoredAgentDialogScreen(ptyId: string): Promise<void> {
    if (this.restoredAgentDialogRuledOutPtys.has(ptyId)) {
      return
    }
    if (!this.providerSnapshotPreferredPtys.has(ptyId)) {
      this.ruleOutRestoredAgentDialog(
        ptyId,
        (await this.readCurrentTerminalWaitScreen(ptyId))?.lines
      )
      return
    }
    if (!this.readCurrentProviderVisibleState(ptyId)) {
      await withTimeout(
        this.captureProviderVisibleState(ptyId),
        TERMINAL_INTERACTIVE_WAIT_PROBE_TIMEOUT_MS,
        null
      )
    }
    this.ruleOutRestoredAgentDialog(ptyId, this.readCurrentDialogScreenWithoutRead(ptyId))
  }

  private ruleOutRestoredAgentDialog(ptyId: string, lines: readonly string[] | null | undefined) {
    if (
      lines?.some((line) => line.trim() !== '') &&
      !showsClaudeDialog(lines) &&
      detectTerminalWaitBlockedReason(lines.join('\n')) === null
    ) {
      this.restoredAgentDialogRuledOutPtys.add(ptyId)
    }
  }
}
