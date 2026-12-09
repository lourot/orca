import React, { useEffect, useMemo } from 'react'
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type Modifier
} from '@dnd-kit/core'
import { useAppStore } from '@/store/index'
import { TooltipProvider } from '@/components/ui/tooltip'
import { clampSidebarResizeWidth, useSidebarResize } from '@/hooks/useSidebarResize'
import SidebarHeader from './SidebarHeader'
import SidebarProjectQueryField from './SidebarProjectQueryField'
import SidebarNav from './SidebarNav'
import { LEFT_SIDEBAR_MIN_WIDTH, LEFT_SIDEBAR_MAX_WIDTH } from './left-sidebar-width'
import { setSidebarLiveWidth } from './sidebar-live-width'
import SetupScriptPromptCard from './SetupScriptPromptCard'
import WorktreeList from './worktree-list/listing/WorktreeList'
import WslMovedProjectsSection from '../wsl-move/WslMovedProjectsSection'
import HiddenProjectsSection from './hidden-projects/HiddenProjectsSection'
import SidebarToolbar from './chrome/SidebarToolbar'
import WorkspaceKanbanDrawer from './workspace-board/surface/WorkspaceKanbanDrawer'
import type { VirtualizedScrollAnchor } from '@/hooks/useVirtualizedScrollAnchor'
import { cn } from '@/lib/utils'
import { translate } from '@/i18n/i18n'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import { FolderPlus, Loader2 } from 'lucide-react'
import { useSidebarProjectDrop } from './project-admission/drop/useSidebarProjectDrop'
import { useWorkspaceBoardPanel } from './workspace-board/surface/useWorkspaceBoardPanel'
import { resolveLeftSidebarStyleVariables } from '@/lib/left-sidebar-appearance'
import { lazyWithRetry } from '@/lib/lazy-with-retry'
import { LocalGitToolchainScanBanner } from './LocalGitToolchainScanBanner'
import { SeveredTerminalDaemonBanner } from './SeveredTerminalDaemonBanner'
import { StalledTerminalDaemonBanner } from './StalledTerminalDaemonBanner'
import { StartupWorktreeRefreshStatus } from './StartupWorktreeRefreshStatus'

const WorktreeMetaDialog = lazyWithRetry(
  () => import('./workspace-card/metadata/WorktreeMetaDialog')
)
const GeneralNotesDialog = lazyWithRetry(() => import('./GeneralNotesDialog'))
const RemoveFolderDialog = lazyWithRetry(() => import('./RemoveFolderDialog'))
const SleepTwinWorkspaceDialog = lazyWithRetry(
  () => import('./workspace-actions/sleep/SleepTwinWorkspaceDialog')
)
const WorktreeVisibilityDialog = lazyWithRetry(
  () => import('./workspace-visibility/dialog/WorktreeVisibilityDialog')
)
const OrcaYamlTrustDialog = lazyWithRetry(() => import('./OrcaYamlTrustDialog'))
const ForgetSshWorkspaceDialog = lazyWithRetry(
  () => import('./workspace-actions/deletion/ForgetSshWorkspaceDialog')
)
const AgentDashboardSidebarHost = lazyWithRetry(() => import('./AgentDashboardSidebarHost'))

const SIDEBAR_RESIZE_KEYBOARD_STEP = 16

type SidebarProps = {
  worktreeScrollOffsetRef: React.MutableRefObject<number>
  worktreeScrollAnchorRef: React.MutableRefObject<VirtualizedScrollAnchor>
}

function Sidebar({
  worktreeScrollOffsetRef,
  worktreeScrollAnchorRef
}: SidebarProps): React.JSX.Element {
  useUiLanguageRevision()
  const sidebarOpen = useAppStore((s) => s.sidebarOpen)
  const sidebarWidth = useAppStore((s) => s.sidebarWidth)
  const setSidebarWidth = useAppStore((s) => s.setSidebarWidth)
  const repos = useAppStore((s) => s.repos)
  const botsEnabled = useBotsEnabled()
  const startupWorktreeRefreshCompleted = useAppStore((s) => s.startupWorktreeRefreshCompleted)
  const settings = useAppStore((s) => s.settings)
  const showAgentDashboard = settings?.experimentalAgentDashboardPopout === true
  // Frozen per profile at first load: new profiles get no Workspace board entry point at all.
  const workspaceBoardAvailable = isWorkspaceBoardAvailable(settings)
  // With the experimental Activity Center and app rail on, Activity is an inbox opened from the rail; it mounts only while open.
  const activityInbox = useAppStore(selectActivityInboxEnabled)
  const agentDashboardDrawerOpen = useAppStore((s) => s.agentDashboardDrawerOpen)
  const setAgentDashboardDrawerOpen = useAppStore((s) => s.setAgentDashboardDrawerOpen)
  const [projectsCollapseTarget, setProjectsCollapseTarget] = React.useState<HTMLDivElement | null>(
    null
  )
  const fetchAllWorktrees = useAppStore((s) => s.fetchAllWorktrees)
  const [agentRevealTarget, setAgentRevealTarget] = React.useState<HTMLDivElement | null>(null)
  const activeModal = useAppStore((s) => s.activeModal)
  const statusBarVisible = useAppStore((s) => s.statusBarVisible)
  const leftSidebarStyle = useMemo(() => resolveLeftSidebarStyleVariables(settings), [settings])
  const { dropOwnerRef, dropHandlers, affordance } = useSidebarProjectDrop()
  const {
    workspaceBoardOpen,
    workspaceBoardRenderedOpen,
    workspaceBoardDragPreviewOpen,
    workspaceBoardMenuOpen,
    toggleWorkspaceBoard,
    handleWorkspaceBoardOpenChange,
    setWorkspaceBoardMenuOpen,
    closeWorkspaceBoard,
    previewWorkspaceBoardFromDrag,
    solidifyWorkspaceBoardFromDrag,
    cancelWorkspaceBoardDragPreview
  } = useWorkspaceBoardPanel()

  const repoCount = repos.length
  const previousRepoCountRef = React.useRef(repoCount)
  useEffect(() => {
    const repoCountChanged = previousRepoCountRef.current !== repoCount
    previousRepoCountRef.current = repoCount
    // Why: App owns the initial all-host scan; partial startup catalogs must not trigger broad scans or stale-state purges.
    if (startupWorktreeRefreshCompleted && repoCountChanged && repoCount > 0) {
      void fetchAllWorktrees()
    }
  }, [repoCount, startupWorktreeRefreshCompleted, fetchAllWorktrees])

  useEffect(() => {
    if (!sidebarOpen && workspaceBoardRenderedOpen) {
      closeWorkspaceBoard()
    }
  }, [closeWorkspaceBoard, sidebarOpen, workspaceBoardRenderedOpen])

  useEffect(() => {
    if (!showAgentDashboard && agentDashboardDrawerOpen) {
      setAgentDashboardDrawerOpen(false)
    }
  }, [agentDashboardDrawerOpen, setAgentDashboardDrawerOpen, showAgentDashboard])

  const { containerRef, onResizeStart } = useSidebarResize<HTMLDivElement>({
    isOpen: sidebarOpen,
    width: sidebarWidth,
    minWidth: LEFT_SIDEBAR_MIN_WIDTH,
    maxWidth: LEFT_SIDEBAR_MAX_WIDTH,
    deltaSign: 1,
    setWidth: setSidebarWidth,
    onDraftWidthChange: setSidebarLiveWidth
  })

  /** Use the same limits and saved width for pointer and keyboard resizing. */
  function handleResizeKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    if (!isResizing) {
      const step =
        event.key === 'ArrowLeft' ? -SIDEBAR_RESIZE_KEYBOARD_STEP : SIDEBAR_RESIZE_KEYBOARD_STEP
      setSidebarWidth(
        clampSidebarResizeWidth(sidebarWidth + step, LEFT_SIDEBAR_MIN_WIDTH, LEFT_SIDEBAR_MAX_WIDTH)
      )
    }
  }

  // A collapsed sidebar takes no drops.
  const sidebarRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      containerRef.current = node
      dropOwnerRef(sidebarOpen ? node : null)
      setWorkspaceListRegionPresent(node !== null)
    },
    [containerRef, dropOwnerRef, sidebarOpen]
  )

  const botsSection = botsShown ? (
    <SidebarBotsSplit
      key="bots"
      projectsCollapsed={projectsCollapsed}
      projectsFirst={projectsFirst}
    >
      <React.Suspense fallback={null}>
        <SidebarBotsSection onOpenBot={closeWorkspaceBoard} reorderable />
      </React.Suspense>
    </SidebarBotsSplit>
  ) : null
  const projectsSection = (
    <React.Fragment key="projects">
      <SidebarHeader
        activityInbox={activityInbox}
        activityBadgeTarget={setAgentBadgeTarget}
        activityTooltipTarget={setAgentBadgeTooltipTarget}
        onWorkspaceBoardMenuOpenChange={setWorkspaceBoardMenuOpen}
        activityOptionsTarget={setAgentOptionsTarget}
        activityCountTarget={setActivityCountTarget}
        collapsible={botsShown}
        projectsCollapseTarget={setProjectsCollapseTarget}
      />
      <SeveredTerminalDaemonBanner />
      <StalledTerminalDaemonBanner />
      <React.Suspense
        fallback={sidebarBody === 'agents' ? <div className="min-h-0 flex-1" /> : null}
      >
        <ActivityThreadCollapseContext.Provider value={agentsCollapseState}>
          <SidebarActivityBody
            inbox={activityInbox}
            active={sidebarBody === 'agents'}
            readFilter={agentReadFilter}
            setReadFilter={setAgentReadFilter}
            groupBy={agentGroupBy}
            setGroupBy={setAgentGroupBy}
            query={agentQuery}
            setQuery={setAgentQuery}
            optionsTarget={agentOptionsTarget}
            countTarget={activityCountTarget}
            badgeTarget={agentBadgeTarget}
            badgeTooltipTarget={agentBadgeTooltipTarget}
            scrollTopRef={agentsScrollTopRef}
          />
        </ActivityThreadCollapseContext.Provider>
      </React.Suspense>
      {sidebarBody !== 'agents' && (
        <>
          {projectsCollapsed ? null : (
            <>
              <LocalGitToolchainScanBanner />
              <StartupWorktreeRefreshStatus />
              <WorktreeCardsIntroNotice />
            </>
          )}
          <SidebarProjectsListSlot botsShown={botsShown} collapsed={projectsCollapsed}>
            <WorktreeList
              scrollOffsetRef={worktreeScrollOffsetRef}
              scrollAnchorRef={worktreeScrollAnchorRef}
              workspaceBoardOpen={workspaceBoardOpen}
              onWorktreeCardClick={closeWorkspaceBoard}
              // Omitted callbacks fall back to the no-op that turns the drag-to-board preview off.
              {...(workspaceBoardAvailable
                ? {
                    onWorkspaceBoardDragPreviewStart: previewWorkspaceBoardFromDrag,
                    onWorkspaceBoardDragPreviewCommit: solidifyWorkspaceBoardFromDrag,
                    onWorkspaceBoardDragPreviewCancel: cancelWorkspaceBoardDragPreview
                  }
                : {})}
              projectsCollapseTarget={projectsCollapseTarget}
            />
          </SidebarProjectsListSlot>
          {projectsCollapsed ? null : <WslMovedProjectsSection />}
          {projectsCollapsed ? null : <HiddenProjectsSection />}
        </>
      )}
    </React.Fragment>
  )

  return (
    <TooltipProvider>
      <div className="relative flex min-h-0 flex-shrink-0 scrollbar-sleek-parent">
        <div
          ref={sidebarRef}
          id="workspace-sidebar-panel"
          className={cn(
            'relative min-h-0 flex-shrink-0 bg-worktree-sidebar flex flex-col overflow-hidden',
            // Reserve the divider inside this width, clear of both the scrollbar and terminal cells.
            sidebarOpen && 'pr-1'
          )}
          style={leftSidebarStyle}
          // Hidden rows stay mounted but out of the tab order, pointer and accessibility tree.
          inert={hiddenByRailPage || undefined}
          aria-hidden={hiddenByRailPage || undefined}
          {...dropHandlers}
        >
          {rowsMounted && (
            <>
              <SidebarNav />
              <SidebarHeader
                onWorkspaceBoardMenuOpenChange={setWorkspaceBoardMenuOpen}
                projectsCollapseTarget={setProjectsCollapseTarget}
                agentRevealTarget={setAgentRevealTarget}
              />
              <SeveredTerminalDaemonBanner />
              <StalledTerminalDaemonBanner />
              <SidebarProjectQueryField />
              <LocalGitToolchainScanBanner />
              <StartupWorktreeRefreshStatus />
              <WorktreeList
                scrollOffsetRef={worktreeScrollOffsetRef}
                scrollAnchorRef={worktreeScrollAnchorRef}
                workspaceBoardOpen={workspaceBoardOpen}
                onWorktreeCardClick={closeWorkspaceBoard}
                onWorkspaceBoardDragPreviewStart={previewWorkspaceBoardFromDrag}
                onWorkspaceBoardDragPreviewCommit={solidifyWorkspaceBoardFromDrag}
                onWorkspaceBoardDragPreviewCancel={cancelWorkspaceBoardDragPreview}
                projectsCollapseTarget={projectsCollapseTarget}
                agentRevealTarget={agentRevealTarget}
              />
              <WslMovedProjectsSection />

              {/* mt-auto keeps the toolbar at the bottom when both sections are folded and nothing grows. */}
              <div className="relative mt-auto shrink-0">
                <SetupScriptPromptCard />

                <SidebarToolbar
                  workspaceBoardAvailable={workspaceBoardAvailable}
                  workspaceBoardOpen={workspaceBoardOpen}
                  workspaceBoardDragPreviewOpen={workspaceBoardDragPreviewOpen}
                  onWorkspaceBoardToggle={toggleWorkspaceBoard}
                />
              </div>
            </>
          )}

          {sidebarOpen && affordance.visible ? (
            <div
              className={cn(
                'pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-1.5 rounded-md border bg-worktree-sidebar-accent/95 px-4 text-center text-worktree-sidebar-accent-foreground shadow-xs',
                affordance.tone === 'blocked'
                  ? 'border-destructive/70'
                  : 'border-worktree-sidebar-ring/70'
              )}
            >
              {affordance.tone === 'busy' ? (
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
              ) : (
                <FolderPlus className="size-5 text-muted-foreground" />
              )}
              <div className="text-sm font-medium">{affordance.label}</div>
              <div className="text-xs text-muted-foreground">{affordance.description}</div>
            </div>
          ) : null}
        </div>

        {sidebarOpen ? (
          <div
            data-sidebar-resize-handle=""
            role="separator"
            aria-label={translate('sidebar.resizeWorkspaceSidebar', 'Resize workspace sidebar')}
            aria-orientation="vertical"
            aria-controls="workspace-sidebar-panel"
            aria-valuemin={LEFT_SIDEBAR_MIN_WIDTH}
            aria-valuemax={LEFT_SIDEBAR_MAX_WIDTH}
            aria-valuenow={Math.round(sidebarWidth)}
            tabIndex={0}
            className={cn(
              'group absolute inset-y-0 right-0 z-10 w-1 cursor-col-resize outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring',
              isResizing && 'bg-ring/10'
            )}
            onMouseDown={(event) => {
              if (event.button === 0) {
                onResizeStart(event)
              }
            }}
            onKeyDown={handleResizeKeyDown}
          >
            <div
              className={cn(
                'pointer-events-none absolute inset-y-0 right-0 w-px transition-colors',
                isResizing ? 'bg-ring' : 'bg-transparent group-hover:bg-ring/50'
              )}
            />
          </div>
        ) : null}
      </div>

      {/* Render dialogs outside the sidebar to avoid clipping; mount each flow only while its modal is active. */}
      <React.Suspense fallback={null}>
        {activeModal === 'edit-meta' ? <WorktreeMetaDialog /> : null}
        {activeModal === 'general-notes' ? <GeneralNotesDialog /> : null}
        {activeModal === 'confirm-remove-folder' ? <RemoveFolderDialog /> : null}
        {activeModal === 'confirm-sleep-twin' ? <SleepTwinWorkspaceDialog /> : null}
        {activeModal === 'worktree-visibility' ? <WorktreeVisibilityDialog /> : null}
        {activeModal === 'confirm-orca-yaml-hooks' ? <OrcaYamlTrustDialog /> : null}
        {activeModal === 'forget-ssh-workspace' ? <ForgetSshWorkspaceDialog /> : null}
      </React.Suspense>
      {sidebarOpen ? (
        <WorkspaceKanbanDrawer
          leftSidebarStyle={leftSidebarStyle}
          open={workspaceBoardRenderedOpen}
          statusBarVisible={statusBarVisible}
          dragPreview={workspaceBoardDragPreviewOpen}
          preserveOpenForMenu={workspaceBoardMenuOpen}
          onOpenChange={handleWorkspaceBoardOpenChange}
          onMenuOpenChange={setWorkspaceBoardMenuOpen}
        />
      ) : null}
      {showAgentDashboard ? (
        <React.Suspense fallback={null}>
          <AgentDashboardSidebarHost
            sidebarOpen={sidebarOpen}
            workspaceBoardOpen={workspaceBoardOpen}
            closeWorkspaceBoard={closeWorkspaceBoard}
            leftSidebarStyle={leftSidebarStyle}
            statusBarVisible={statusBarVisible}
          />
        </React.Suspense>
      ) : null}
    </TooltipProvider>
  )
}

export default React.memo(Sidebar)
