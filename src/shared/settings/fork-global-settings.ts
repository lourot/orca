import type { AgentLaunchChoices } from '../agent-launch/choices/agent-launch-choices'
import type { BacklogNewTaskSettings } from '../backlog-new-task-settings'
import type { GlobalSettingsBase } from './global-settings-base'
import type { RollingAgentTitleSettings } from '../workspace-layout/tab-groups/tab-types'
import type { WorktreeTagColorSettings } from '../worktree/worktree-tag-colors'
import type { EditorSaveNormalizationSettings } from '../editor-save-normalization-settings'
import type { AgentMessageLogSettings } from '../agent-message-log-contract'
import type { BrowserTabsPageSettings } from '../browser-tabs-page-settings'
import type { JiraKeyLinkSettings } from '../jira/jira-key-text-links'

/** Fork-only settings groups, composed into GlobalSettings beside upstream's GlobalSettingsBase. */
export type ForkGlobalSettings = RollingAgentTitleSettings &
  EditorSaveNormalizationSettings &
  BacklogNewTaskSettings &
  AgentMessageLogSettings &
  BrowserTabsPageSettings &
  JiraKeyLinkSettings &
  WorktreeTagColorSettings & {
    /** Un-collapse the project folder holding an automation run's workspace when the run starts. */
    expandProjectOnAutomationStart?: boolean
    /** Experimental: name new-workspace terminal session forks. Off keeps automatic naming. */
    experimentalForkWorkspaceName?: boolean
    /** Opt-in visual magnification for locally rendered browser pages; absent or false disables it. */
    experimentalBrowserVisualZoom?: boolean
    /** Backlog.md project last chosen in Tasks; null opens the first supported project. */
    defaultBacklogProject: string | null
    /** Presentation only; no name or an empty name selects the fork default. */
    titlebarAppName?: string
    /** Absolute paths of local VS Code snippet files offered by Insert Snippet; absent = none. */
    editorSnippetFiles?: string[]
    /** Per-agent model and effort for fresh automation sessions that choose neither. */
    automationAgentLaunchChoices?: AgentLaunchChoices
    /** While Keep computer awake holds, hold the display too. Absent means off; computers that need their screen on hold it regardless. */
    keepScreenOn?: boolean
  }

/** Upstream's settings groups plus the fork's, composed into GlobalSettings. */
export type GlobalSettingsBaseWithFork = GlobalSettingsBase & ForkGlobalSettings
