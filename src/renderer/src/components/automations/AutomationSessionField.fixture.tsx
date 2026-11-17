import { defineFixture } from '../../component-fixtures/component-fixture'
import {
  AUTOMATION_EDITOR_SEGMENTED_ITEM_CLASS,
  type AutomationDraft
} from './AutomationEditorDialog'
import { AUTOMATION_EDITOR_SEGMENTED_GRID_CLASS } from './automation-page-parts'
import { AutomationSessionField } from './AutomationSessionField'

const draft: AutomationDraft = {
  name: '',
  prompt: '',
  agentId: 'claude',
  extraAgentArgs: '',
  projectId: '',
  workspaceMode: 'existing',
  workspaceId: '',
  baseBranch: '',
  reuseSession: false,
  skipWhileSessionOpen: false,
  skipWhileAgentOpen: true,
  keepSessionOpen: false,
  precheckCommand: '',
  precheckTimeoutSeconds: '60',
  preset: 'daily',
  time: '07:00',
  dayOfWeek: '1',
  customSchedule: '',
  missedRunGraceMinutes: '720',
  savedSchedule: null,
  minMinutesSinceLastRun: '0',
  skipWhileRunActive: true,
  scheduleWarning: null
}

/** Four choices in the editor's 320px settings sidebar, which pads 20px on each side. */
export const skipIfAny = defineFixture({
  width: 320,
  render: () => (
    <div className="px-5 py-5">
      <AutomationSessionField
        draft={draft}
        toggleGroupClassName={AUTOMATION_EDITOR_SEGMENTED_GRID_CLASS}
        toggleItemClassName={AUTOMATION_EDITOR_SEGMENTED_ITEM_CLASS}
        onDraftChange={() => undefined}
      />
    </div>
  )
})
