import type { BacklogNewTaskSettings } from './backlog-new-task-settings'
import type { BrowserExtensionGlobalSettings } from './browser/extensions/browser-extension-settings'
import type { ClaudeAgentViewSettings } from './claude-agent-view'
import type { BrowserLinkOpeningSettings } from './browser-link-opening-settings'
import type { BrowserPasswordsGlobalSettings } from './browser-passwords-types'
import type { ClaudeAccountSwitchSettings } from './claude-account-switch-settings'
import type { ManagedAccountNameSettings } from './managed-account-display-names'
import type { ExternalConversationSettings } from './external-conversation-settings'
import type { NativeChatGlobalSettings } from './native-chat/native-chat-appearance-settings'
import type { NativeChatIdleStopSettings } from './native-chat/native-chat-idle-stop'
import type { EditorTypographySettings } from './editor-typography-settings-types'
import type { PluginAppearanceSettings } from './plugin-appearance-settings-types'
import type { PluginFileTypeSuggestionSettings } from './plugins/contributions/plugin-file-type'
import type { PluginUpdatePolicySettings } from './plugins/catalog/plugin-update-policy'
import type { PluginSystemSettings } from './plugins/plugin-system-settings'
import type { TerminalScrollSettings } from './terminal/appearance/terminal-scroll-settings'
import type { WorktreeDeletionPreferences } from './worktree-deletion-preferences'
import type { AgentPermissionGlobalSettings } from './agent-launch/permissions/tui-agent-permission-choice'
import type { RollingAgentTitleSettings } from './tab-types'
import type { WorktreeTagColorSettings } from './worktree/worktree-tag-colors'
import type { EditorSaveNormalizationSettings } from './editor-save-normalization-settings'
import type { AgentMessageLogSettings } from './agent-message-log-contract'
import type { BrowserTabsPageSettings } from './browser-tabs-page-settings'
import type { JiraKeyLinkSettings } from './jira/jira-key-text-links'
import type { TerminalColorOverrideGlobalSettings } from './terminal-themes/terminal-color-overrides'
import type { WindowMaterialSettings } from './window-material'
import type { EditorSaveSettings } from './editor-save-settings'

/** Settings groups owned by their feature modules and composed into GlobalSettings. */
export type GlobalSettingsBase = ClaudeAgentViewSettings &
  NativeChatGlobalSettings &
  NativeChatIdleStopSettings &
  WorktreeDeletionPreferences &
  ClaudeAccountSwitchSettings &
  ManagedAccountNameSettings &
  AgentPermissionGlobalSettings &
  ExternalConversationSettings &
  BrowserLinkOpeningSettings &
  BrowserExtensionGlobalSettings &
  PluginAppearanceSettings &
  EditorTypographySettings &
  PluginFileTypeSuggestionSettings &
  PluginUpdatePolicySettings &
  PluginSystemSettings &
  TerminalScrollSettings &
  TerminalColorOverrideGlobalSettings &
  WindowMaterialSettings &
  RollingAgentTitleSettings &
  EditorSaveNormalizationSettings &
  BacklogNewTaskSettings &
  AgentMessageLogSettings &
  BrowserTabsPageSettings &
  JiraKeyLinkSettings &
  WorktreeTagColorSettings &
  EditorSaveSettings &
  BrowserPasswordsGlobalSettings & {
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
  }
