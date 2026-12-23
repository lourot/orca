import type { LaunchResumeIdentityEvent } from './launch-resume-identity-event'
import { MAX_PANE_KEY_LEN } from '../../../shared/agent-hook-listener/listener-limits'
import { parsePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import { sameAgentStatusTerminalOwner } from '../../../shared/agent-status/identity/agent-status-terminal-owner'
import { agentProviderSessionsEqual } from '../../../shared/agent-session/lifecycle/resume/agent-provider-session-equality'
import { pickParsedAgentStatusPayload } from '../../../shared/agent-status/contracts/agent-status-types'
import type { EnrichedAgentHookEventPayload } from './server-types'
import type { AgentHookEventPayload } from '../../../shared/agent-hook-listener/listener-event'
import { AgentHookServerModelWait } from './server-model-wait'

/** Bounds the seed clocks kept for panes whose identity was never reported on. */
const LAUNCH_SEED_PANE_MAX = 1024

type LaunchSeed = Pick<LaunchResumeIdentityEvent, 'agentType' | 'providerSession'> & {
  seededAt: number
}

export abstract class AgentHookServerIngestLaunch extends AgentHookServerModelWait {
  // In memory only: a restart leaves no seed, so a hydrated identity never passes for a live launch.
  private readonly launchSeedByPaneKey = new Map<string, LaunchSeed>()

  /** When this process launched the identity the pane still holds unreported. The row's own clocks
   *  move with repainted evidence and may inherit an earlier turn's, so they can't date the launch.
   *  A saved row (no observation) counts once this process resumed its conversation in the pane. */
  launchIdentitySeededAt(paneKey: string): number | undefined {
    const resolved = this.resolvePaneKeyAlias(paneKey)
    const seed = this.launchSeedByPaneKey.get(resolved)
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: this server stores enriched accepted rows in the listener's base-typed cache.
    const row = this.state.lastStatusByPaneKey.get(resolved) as
      | EnrichedAgentHookEventPayload
      | undefined
    return seed &&
      row?.providerSessionOnly === true &&
      (row.observation === undefined || row.observation.origin === 'launch') &&
      row.payload.agentType === seed.agentType &&
      agentProviderSessionsEqual(seed.agentType, row.providerSession, seed.providerSession)
      ? seed.seededAt
      : undefined
  }

  /** Seed resume identity before the first hook; Codex SessionStart waits for the first turn (#10923). */
  recordLaunchResumeIdentity(event: LaunchResumeIdentityEvent): void {
    const paneKey = this.resolvePaneKeyAlias(event.paneKey.trim())
    const parsedPaneKey = parsePaneKey(paneKey)
    if (!parsedPaneKey || paneKey.length > MAX_PANE_KEY_LEN) {
      return
    }
    const worktreeId = this.filedHookWorkspace(paneKey, event.worktreeId?.trim() || undefined, null)
    if (worktreeId === null) {
      return
    }
    const previous = this.state.lastStatusByPaneKey.get(paneKey)
    // Check saved turn authority before the new process forgets its predecessor's exit.
    const savedIdentity = !previous ? this.paneAgentIdentity(paneKey) : null
    this.forgetAgentExitBefore(paneKey, event.launchedAt)
    const sameConversation =
      previous?.payload.agentType === event.agentType &&
      agentProviderSessionsEqual(event.agentType, previous?.providerSession, event.providerSession)
    if (
      previous &&
      !previous.agentPresence?.ended &&
      (sameConversation ||
        (previous.providerSessionOnly !== true &&
          'receivedAt' in previous &&
          typeof previous.receivedAt === 'number' &&
          previous.receivedAt >= event.launchedAt))
    ) {
      // A restart's saved identity of this conversation stays; this launch is now what runs it.
      if (sameConversation && previous.providerSessionOnly === true) {
        this.rememberLaunchSeed(paneKey, event)
      }
      return
    }
    if (
      savedIdentity &&
      !savedIdentity.ended &&
      savedIdentity.status.agentType === event.agentType &&
      sameAgentStatusTerminalOwner(savedIdentity.status, {
        ...event,
        worktreeId,
        connectionId: null
      }) &&
      agentProviderSessionsEqual(
        event.agentType,
        savedIdentity.status.providerSession,
        event.providerSession
      )
    ) {
      const status = savedIdentity.status
      const recovered: EnrichedAgentHookEventPayload = {
        paneKey,
        tabId: parsedPaneKey.tabId,
        worktreeId: status.worktreeId,
        connectionId: status.connectionId,
        providerSession: event.providerSession,
        receivedAt: status.receivedAt,
        stateStartedAt: status.stateStartedAt,
        evidenceObservedAt: Date.now(),
        payload: pickParsedAgentStatusPayload(status)
      }
      recovered.observation = this.stampObservation(recovered, 'launch', Date.now())
      if (this.writeLegacyStatusRow(recovered)) {
        this.commitStatusRowMutation(undefined, recovered)
        this.scheduleStatusPersist()
        this.notifyStatusChangeListeners()
        this.onAgentStatus?.({ ...recovered, isReplay: true })
      }
      return
    }
    const identity: AgentHookEventPayload &
      Pick<EnrichedAgentHookEventPayload, 'retainedForLiveness'> = {
      paneKey,
      tabId: parsedPaneKey.tabId,
      ...(worktreeId ? { worktreeId } : {}),
      connectionId: null,
      providerSession: event.providerSession,
      providerSessionOnly: true,
      // Hydration must retain this identity even if no first turn occurs before restart.
      retainedForLiveness: true,
      payload: { state: 'done', prompt: '', agentType: event.agentType }
    }
    this.applyNormalizedStatus(identity, undefined, 'launch')
    this.rememberLaunchSeed(paneKey, event)
  }

  private rememberLaunchSeed(paneKey: string, event: LaunchResumeIdentityEvent): void {
    this.launchSeedByPaneKey.delete(paneKey)
    this.launchSeedByPaneKey.set(paneKey, {
      agentType: event.agentType,
      providerSession: event.providerSession,
      seededAt: Date.now()
    })
    if (this.launchSeedByPaneKey.size > LAUNCH_SEED_PANE_MAX) {
      const oldest = this.launchSeedByPaneKey.keys().next().value
      if (oldest !== undefined) {
        this.launchSeedByPaneKey.delete(oldest)
      }
    }
  }
}
