import { useWorktreeAgentActivation } from './use-worktree-agent-activation'
import React, { useCallback, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store'
import DashboardAgentRow from '@/components/dashboard/DashboardAgentRow'
import { useNow } from '@/lib/window-activity/use-now'
import { useAgentPresentation, useWorktreeAgentRow } from './useWorktreeAgentRows'
import { useHostRootKeys } from './use-worktree-agent-host-roots'
import { KeyedSummary } from './worktree-card-agent-keyed-summary'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { useWorktreeAgentDisplay } from './use-worktree-agent-display'
import { cn } from '@/lib/class-names'
import { useFocusedAgentPaneKey } from './focused-agent-row-highlight'
import {
  CompactAgentExpansion,
  CompactAgentSummaryButton,
  useCompactAgentExpansionReveal
} from './worktree-card-compact-agents'
import { CompactAgentRow } from './worktree-card-compact-agent-row'
import { buildAgentRowLineageTree } from '@/components/dashboard/agent-row-lineage-model'
import { useWorktreeAgentExpansionState } from './worktree-card-agents-expansion-state'
import { useTranslate } from '@/i18n/use-translate'
import { useWorktreeAgentActivation } from './use-worktree-agent-activation'
import {
  useIsWorktreePickingSendTarget,
  useWorktreeAgentSendTargets
} from './use-worktree-agent-send-targets'
import { opensClaudeParentConversation } from '@/lib/agent-session/navigation/claude-agent-row-view'
import { IdleChildAgentGroupRow } from './worktree-card-idle-child-agents'
import type { AgentChildren } from '@/store/slices/agent-status/projection/agent-row-display-model'
import type { DashboardAgentRow as AgentRow } from '@/components/dashboard/rows/dashboard-agent-row'

const stopBubble = (event: React.SyntheticEvent) => event.stopPropagation()
type Props = {
  worktreeId: string
  /** The card's host; local and remote copies can share a workspace ID, so activation must name it. */
  executionHostId?: ExecutionHostId
  /** Fold compact agents behind the mark stack in the details row. */
  newCardStyle?: boolean
  className?: string
}

export default React.memo(function WorktreeCardAgents({
  worktreeId,
  executionHostId,
  newCardStyle = false,
  className
}: Props) {
  const allRoots = useAgentPresentation(
    `roots\0${worktreeId}`,
    useCallback((p) => p.display.roots(worktreeId), [worktreeId])
  )
  const roots = useHostRootKeys(worktreeId, executionHostId, allRoots)
  return roots.length ? (
    <WorktreeCardAgentsGate
      worktreeId={worktreeId}
      executionHostId={executionHostId}
      newCardStyle={newCardStyle}
      roots={roots}
      hostFiltered={roots !== allRoots}
      className={className}
    />
  ) : null
})

const getAppStoreState = (): ReturnType<typeof useAppStore.getState> => useAppStore.getState()

function WorktreeCardAgentsGate({
  worktreeId,
  executionHostId,
  newCardStyle = false,
  roots,
  hostFiltered,
  className
}: BodyProps) {
  const t = useTranslate()
  const languageRevision = useUiLanguageRevision()
  const { agentActivityDisplayMode, showAgentModels } = useWorktreeAgentDisplay()
  const dropAgentStatus = useAppStore((s) => s.dropAgentStatus)
  const dismissRetainedAgent = useAppStore((s) => s.dismissRetainedAgent)
  const { targetMode: agentSendPopoverTargetMode, agentStatusEpoch } = useAppStore(
    useShallow((s) => selectSendTargetControlInputs(s, worktreeId))
  )
  const sendTargetInputs = useAppStore(useShallow((s) => selectSendTargetInputs(s, worktreeId)))
  const sendPromptToSidebarAgentTarget = useAppStore((s) => s.sendPromptToSidebarAgentTarget)
  const focusedAgentPaneKey = useFocusedAgentPaneKey(worktreeId)

  // Project global acknowledgement state onto this card’s rows to avoid rerenders from other worktrees.
  const agentRowsUnread = useAppStore(useShallow((s) => selectAgentRowsUnread(s, agents)))
  const unvisitedByPaneKey = useMemo(() => {
    const out: Record<string, boolean> = {}
    for (const [index, agent] of agents.entries()) {
      out[agent.paneKey] = agentRowsUnread[index] ?? false
    }
    return out
  }, [agents, agentRowsUnread])

  const handleDismissAgent = useCallback(
    (paneKey: string) => {
      dropAgentStatus(paneKey)
      dismissRetainedAgent(paneKey)
    },
    [dropAgentStatus, dismissRetainedAgent]
  )

  const isAgentSendTargetModeActive = agentSendPopoverTargetMode !== null
  const sendTargetsByPaneKey = useMemo(
    () =>
      recomputeOn([agentStatusEpoch, languageRevision], () => {
        if (!isAgentSendTargetModeActive) {
          return new Map<
            string,
            { status: 'eligible' | 'disabled' | 'sending'; disabledReason?: string }
          >()
        }

        return new Map(
          deriveRunningAgentSendTargets(sendTargetInputs, worktreeId).map((target) => [
            target.paneKey,
            agentSendPopoverTargetMode?.status === 'sending' &&
            agentSendPopoverTargetMode.sendingPaneKey === target.paneKey
              ? {
                  status: 'sending' as const,
                  disabledReason: t(
                    'auto.components.sidebar.WorktreeCardAgents.sendingTarget',
                    'Sending...'
                  )
                }
              : target.disabledReason
                ? {
                    status: target.status,
                    disabledReason: agentSendDisabledReasonLabel(target.disabledReason)
                  }
                : { status: target.status }
          ])
        )
      }),
    [
      // Freshness timers advance this epoch without replacing the status map.
      agentStatusEpoch,
      languageRevision,
      agentSendPopoverTargetMode?.sendingPaneKey,
      agentSendPopoverTargetMode?.status,
      isAgentSendTargetModeActive,
      sendTargetInputs,
      worktreeId,
      t
    ]
  )

  const handleSendTargetClick = useCallback(
    (paneKey: string) => {
      void sendPromptToSidebarAgentTarget(paneKey)
    },
    [sendPromptToSidebarAgentTarget]
  )

  const handleActivateAgentTab = useWorktreeAgentActivation(worktreeId)
  const handleActivateRetainedAgent = useCallback(
    (tabId: string, paneKey: string) => activateRetainedAgentRow(worktreeId, tabId, paneKey),
    [worktreeId]
  )

  const now = useNow(30_000)
  const lineageTree = useMemo(() => buildAgentRowLineageTree(agents), [agents])
  const { rootRows: rootAgents, childrenByParentPaneKey } = lineageTree
  const hasLineage = childrenByParentPaneKey.size > 0
  const collapsedChildAgentSignalStates = useMemo(
    () => buildCollapsedChildAgentSignalStates(childrenByParentPaneKey),
    [childrenByParentPaneKey]
  )
  // Persist disclosure outside component state so virtualizer/sibling-triggered remounts cannot reset it.
  const {
    expandedLineageParents,
    expandedIdleChildGroups,
    compactRootListExpanded,
    toggleLineageParent: toggleLineageParentState,
    toggleIdleChildGroup: toggleIdleChildGroupState,
    toggleCompactRootList
  } = useWorktreeAgentExpansionState(worktreeId)

  const compactAgentListRootRef = useCompactAgentExpansionReveal(
    worktreeId,
    compactRootListExpanded,
    agentActivityDisplayMode === 'compact',
    dispatchSuppressScrollAdjustment
  )
  const toggleLineageParent = useCallback(
    (paneKey: string) => {
      dispatchSuppressScrollAdjustment()
      toggleLineageParentState(paneKey)
    },
    [toggleLineageParentState]
  )
  const toggleIdleChildGroup = useCallback(
    (parentPaneKey: string) => {
      dispatchSuppressScrollAdjustment()
      toggleIdleChildGroupState(parentPaneKey)
    },
    [toggleIdleChildGroupState]
  )

  const sendTargetFor = (paneKey: string) =>
    isAgentSendTargetModeActive
      ? (sendTargetsByPaneKey.get(paneKey) ?? {
          status: 'disabled' as const,
          disabledReason: t(
            'auto.components.sidebar.WorktreeCardAgents.agentUnavailable',
            'Agent is not available'
          )
        })
      : undefined
  // Picker rows are the send targets, so every lineage level stays open while picking.
  const isLineageExpanded = (paneKey: string): boolean =>
    isAgentSendTargetModeActive || expandedLineageParents.has(paneKey)
  const focusedAncestorPaneKeys = useMemo(
    () => lineageAncestorPaneKeys(childrenByParentPaneKey, focusedAgentPaneKey),
    [childrenByParentPaneKey, focusedAgentPaneKey]
  )
  // A collapsed parent stands in for its hidden focused descendant.
  const isFocusedOrHidesFocus = (paneKey: string, expanded: boolean): boolean =>
    paneKey === focusedAgentPaneKey || (!expanded && focusedAncestorPaneKeys.has(paneKey))

  const renderChildAgents = (
    parent: DashboardAgentRowData,
    childAgents: DashboardAgentRowData[],
    renderChild: (childAgent: DashboardAgentRowData, idleGroupExpanded: boolean) => React.ReactNode
  ): React.ReactNode => (
    <ChildAgentsWithIdleGroup
      childAgents={childAgents}
      // Picking shows every child flat; folding would hide send targets.
      flat={isAgentSendTargetModeActive}
      idleExpanded={expandedIdleChildGroups.has(parent.paneKey)}
      onToggleIdle={() => toggleIdleChildGroup(parent.paneKey)}
      layout={agentActivityDisplayMode === 'compact' ? 'compact' : 'full'}
      ariaLevel={(parent.lineage?.depth ?? 0) + 2}
      renderChild={renderChild}
    />
  )
}

function WorktreeCardAgentsBody({
  worktreeId,
  executionHostId,
  newCardStyle = false,
  display,
  expansion,
  rootRef,
  roots,
  hostFiltered,
  className
}: Props & {
  display: ReturnType<typeof useWorktreeAgentDisplay>
  expansion: ReturnType<typeof useWorktreeAgentExpansionState>
  rootRef: React.RefObject<HTMLDivElement | null>
  roots: readonly string[]
  hostFiltered: boolean
}) {
  const t = useTranslate()
  const focusedPaneKey = useFocusedAgentPaneKey(worktreeId)
  const onActivate = useWorktreeAgentActivation(worktreeId, executionHostId)
  const { dropAgentStatus: onDismiss, sendPromptToSidebarAgentTarget: send } = getAppStoreState()
  const targets = useWorktreeAgentSendTargets(worktreeId)
  const onSend = useCallback(
    (key: string) => {
      void send(key)
    },
    [send]
  )
  const { toggleLineageParent: toggleLineage, toggleIdleChildGroup: toggleIdle } = expansion
  const compact = display.agentActivityDisplayMode === 'compact'
  const now = useNow(30_000)
  const context = useMemo(
    () => ({
      worktreeId,
      agentActivityDisplayMode: display.agentActivityDisplayMode,
      showAgentModels: display.showAgentModels,
      expansion,
      focusedPaneKey,
      onActivate,
      onDismiss,
      targets,
      onSend,
      toggleLineage,
      toggleIdle,
      now
    }),
    [
      worktreeId,
      display.agentActivityDisplayMode,
      display.showAgentModels,
      expansion,
      focusedPaneKey,
      onActivate,
      onDismiss,
      targets,
      onSend,
      toggleLineage,
      toggleIdle,
      now
    ]
  )
  const summary = !newCardStyle && compact && roots.length > 1 && !targets
  return (
    <div
      ref={rootRef}
      className={cn(compact ? 'flex flex-col mt-1 gap-0.5' : 'flex flex-col mt-1', className)}
      onClick={stopBubble}
      onDoubleClick={stopBubble}
      onMouseDown={stopBubble}
      onPointerDown={stopBubble}
      role="tree"
      aria-label={t('auto.components.sidebar.WorktreeCardAgents.1b0a156717', 'Agents')}
      data-compact-agent-list={compact || undefined}
    >
      {summary ? (
        <div
          className={cn(
            'compact-agent-summary-panel',
            expansion.compactRootListExpanded && 'compact-agent-summary-panel-expanded'
          )}
        >
          <KeyedSummary
            worktreeId={worktreeId}
            roots={roots}
            hostFiltered={hostFiltered}
            expanded={expansion.compactRootListExpanded}
            onToggle={expansion.toggleCompactRootList}
          />
          <CompactAgentExpansion expanded={expansion.compactRootListExpanded}>
            <AgentBranches
              keysToRender={roots}
              context={context}
              timerActive={expansion.compactRootListExpanded}
              root
            />
          </CompactAgentExpansion>
        </div>
      ) : (
        <AgentBranches keysToRender={roots} context={context} timerActive root />
      )}
    </div>
  )
}
const AgentBranches = React.memo(function AgentBranches({
  keysToRender,
  context,
  timerActive,
  root = false
}: {
  keysToRender: readonly string[]
  context: BranchContext
  timerActive: boolean
  root?: boolean
}) {
  return (
    <>
      {keysToRender.map((key) => (
        <AgentBranch
          key={key}
          paneKey={key}
          context={context}
          timerActive={timerActive}
          root={root}
        />
      ))}
    </>
  )
})
const AgentBranch = React.memo(function AgentBranch({
  paneKey,
  context,
  timerActive,
  root
}: {
  paneKey: string
  context: BranchContext
  timerActive: boolean
  root: boolean
}) {
  const row = useWorktreeAgentRow(paneKey)
  const children = useAgentPresentation(
    `children\0${paneKey}`,
    useCallback((p) => p.display.children(paneKey), [paneKey])
  )
  const focusedDescendant = useAgentPresentation(
    `children\0${paneKey}`,
    useCallback(
      (p) => {
        const seen = new Set<string>()
        for (
          let key = context.focusedPaneKey;
          key && !seen.has(key);
          key = p.row(key)?.lineage?.parentPaneKey ?? null
        ) {
          if (key === paneKey) {
            return true
          }
          seen.add(key)
        }
        return false
      },
      [context.focusedPaneKey, paneKey]
    )
  )
  const acknowledgedAt = useAppStore((s) => s.acknowledgedAgentsByPaneKey[paneKey] ?? 0)
  const t = useTranslate()
  if (!row) {
    return null
  }
  const compact = context.agentActivityDisplayMode === 'compact',
    expanded = Boolean(context.targets) || context.expansion.expandedLineageParents.has(paneKey)
  const hasChildren = children.keys.length > 0,
    idleExpanded = context.expansion.expandedIdleChildGroups.has(paneKey)
  const target = context.targets
    ? (context.targets.get(paneKey) ?? {
        status: 'disabled' as const,
        disabledReason: t(
          'auto.components.sidebar.WorktreeCardAgents.agentUnavailable',
          'Agent is not available'
        )
      })
    : undefined
  const common = {
    agent: row,
    showModel: context.showAgentModels,
    now: context.now,
    isUnvisited: row.rowSource === 'live' && acknowledgedAt < agentAttentionTurnAt(row.entry),
    onActivate: context.onActivate,
    childAgentCount: hasChildren ? children.keys.length : undefined,
    childAgentsExpanded: expanded,
    collapsedChildAgentsState: hasChildren && !expanded ? children.signal : undefined,
    onToggleChildAgents:
      hasChildren && !context.targets ? () => context.toggleLineage(paneKey) : undefined,
    isFocusedPane: paneKey === context.focusedPaneKey || (!expanded && focusedDescendant),
    sendTargetStatus: target?.status,
    sendTargetDisabledReason: target?.disabledReason,
    onSendTargetClick: context.targets ? context.onSend : undefined
  }
  const childList = (
    <AgentBranchChildren
      row={row}
      childState={children}
      context={context}
      timerActive={timerActive && expanded}
      idleExpanded={idleExpanded}
    />
  )
  return (
    <div className={compact ? cn('min-w-0', root && 'ms-2') : undefined}>
      {compact ? (
        <CompactAgentRow
          {...common}
          parentConversationDescription={
            opensClaudeParentConversation(row)
              ? t('auto.lib.claudeAgentRowView.openParentConversation', 'Open parent conversation')
              : undefined
          }
          cacheTimerActive={timerActive}
        />
      ) : (
        <DashboardAgentRow
          {...common}
          onDismiss={context.onDismiss}
          stateDotSize="sm"
          hideExpand
          hideLineageConnectors
        />
      )}
      {hasChildren ? (
        compact ? (
          <CompactAgentExpansion expanded={expanded}>
            <div className="worktree-agent-lineage-children flex flex-col gap-0.5">{childList}</div>
          </CompactAgentExpansion>
        ) : expanded ? (
          <div className="worktree-agent-lineage-children">{childList}</div>
        ) : null
      ) : null}
    </div>
  )
})
const AgentBranchChildren = React.memo(
  function AgentBranchChildren({
    row,
    childState: children,
    context,
    timerActive,
    idleExpanded
  }: {
    row: AgentRow
    childState: AgentChildren
    context: BranchContext
    timerActive: boolean
    idleExpanded: boolean
  }) {
    const compact = context.agentActivityDisplayMode === 'compact',
      active = context.targets ? children.keys : children.active,
      idle = context.targets ? [] : children.idle
    return (
      <>
        <AgentBranches keysToRender={active} context={context} timerActive={timerActive} />
        {idle.length > 0 ? (
          <>
            <IdleChildAgentGroupRow
              count={idle.length}
              expanded={idleExpanded}
              onToggle={() => context.toggleIdle(row.paneKey)}
              layout={compact ? 'compact' : 'full'}
              ariaLevel={(row.lineage?.depth ?? 0) + 2}
            />
            {compact ? (
              <CompactAgentExpansion expanded={idleExpanded}>
                <AgentBranches
                  keysToRender={idle}
                  context={context}
                  timerActive={timerActive && idleExpanded}
                />
              </CompactAgentExpansion>
            ) : idleExpanded ? (
              <AgentBranches keysToRender={idle} context={context} timerActive={timerActive} />
            ) : null}
          </>
        ) : null}
      </>
    )
  },
  (before, after) =>
    before.row.paneKey === after.row.paneKey &&
    before.row.lineage === after.row.lineage &&
    before.childState === after.childState &&
    before.context === after.context &&
    before.timerActive === after.timerActive &&
    before.idleExpanded === after.idleExpanded
)
