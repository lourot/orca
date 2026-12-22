import type { GlobalSettings } from './global-settings-types'

/** Defaults for the fork-only settings, kept out of upstream's buildDefaultSettings. */
export function forkDefaultGlobalSettings(): Pick<
  GlobalSettings,
  | 'jiraKeyLinks'
  | 'editorNormalizeOnSave'
  | 'showMessagesButton'
  | 'showBrowserTabsButton'
  | 'expandProjectOnAutomationStart'
  | 'defaultBacklogProject'
  | 'backlogNewTaskPriority'
  | 'backlogNewTaskAssignees'
  | 'backlogNewTaskLabels'
  | 'automationAgentLaunchChoices'
  | 'tabRollingAgentTitle'
  | 'experimentalForkWorkspaceName'
> {
  return {
    jiraKeyLinks: { baseUrl: '', projectKeys: [] },
    editorNormalizeOnSave: true,
    showMessagesButton: true,
    showBrowserTabsButton: true,
    expandProjectOnAutomationStart: true,
    defaultBacklogProject: null,
    backlogNewTaskPriority: '',
    backlogNewTaskAssignees: '',
    backlogNewTaskLabels: '',
    automationAgentLaunchChoices: {},
    tabRollingAgentTitle: false,
    experimentalForkWorkspaceName: false
  }
}
