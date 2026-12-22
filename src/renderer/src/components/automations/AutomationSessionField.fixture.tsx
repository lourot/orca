import { defineFixture } from '../../component-fixtures/component-fixture'
import type { AutomationDraft } from './authoring/AutomationEditorDialog'
import { AutomationSessionField } from './authoring/AutomationSessionField'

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
  scheduleWarning: null,
  bot: null
}

/** Four choices in the editor's 320px settings sidebar, which pads 20px on each side. */
export const skipIfAny = defineFixture({
  width: 320,
  render: () => (
    <div className="px-5 py-5">
      <AutomationSessionField draft={draft} onDraftChange={() => undefined} />
    </div>
  )
})
