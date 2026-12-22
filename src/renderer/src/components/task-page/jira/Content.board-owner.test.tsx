// @vitest-environment happy-dom

import { useState, type ComponentProps } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { TaskPageComposerActionsModel } from '../use-task-page-composer-actions'
import type { TaskPageJiraBoardView } from './boards/task-page-jira-board-view'
import type { TaskSourceContext } from '../../../../../shared/work-items/task-source-context'
import { defaultJiraListColumnIds, visibleJiraListColumns } from './listing/jira-list-columns'
import { TaskPageJiraContent } from './Content'
import type * as I18n from '@/i18n/i18n'

type BoardProps = ComponentProps<typeof TaskPageJiraBoardView>
vi.mock('@/components/task-page/jira/boards/task-page-jira-board-view', () => ({
  TaskPageJiraBoardView: ({ target, scopeKey, issues }: BoardProps) => {
    const [draft, setDraft] = useState('')
    return (
      <div>
        <input
          aria-label="Pending board comment"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <output data-testid="board-owner">{JSON.stringify(target)}</output>
        <output data-testid="board-scope">{scopeKey}</output>
        <output data-testid="board-issues">{issues.map((issue) => issue.key).join(',')}</output>
      </div>
    )
  }
}))
vi.mock('@/components/JiraIssueWorkspace', () => ({ default: () => null }))
vi.mock('@/components/task-page/linear/Content', () => ({ TaskPageLinearContent: () => null }))
vi.mock('@/components/jira-list-columns-menu', () => ({ JiraListColumnsMenu: () => null }))
vi.mock('@/i18n/i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof I18n>()),
  translate: (_key: string, fallback: string) => fallback
}))

afterEach(cleanup)

const source: TaskSourceContext = {
  kind: 'task-source',
  provider: 'jira',
  projectId: 'content-owner-project',
  hostId: 'runtime:explicit-jira-owner'
}

function model(sourceContext: TaskSourceContext | null): TaskPageComposerActionsModel {
  const columns = defaultJiraListColumnIds()
  const fixture = {
    jiraStatus: { credentialError: null },
    jiraHasWorkspace: false,
    getJiraIssueWorkspaces: () => [],
    jiraStatusReady: true,
    jiraConnected: true,
    selectedJiraSiteId: 'site-a',
    hideTaskSource: vi.fn(),
    taskSource: 'jira',
    closeTaskDetailPage: vi.fn(),
    selectedJiraIssue: null,
    jiraDetailSourceContext: sourceContext,
    openJiraDetailPage: vi.fn(),
    jiraIssues: [],
    jiraIssueListMeta: { truncated: false },
    jiraLoading: false,
    jiraError: null,
    jiraErrorDetailsOpen: false,
    setJiraErrorDetailsOpen: vi.fn(),
    jiraJqlRejection: null,
    jiraSearchInput: '',
    jiraOrderBy: 'updated',
    jiraOrderDirection: 'desc',
    handleJiraSort: vi.fn(),
    jiraColumnIds: columns,
    jiraColumns: visibleJiraListColumns(columns),
    toggleJiraColumn: vi.fn(),
    displayedJiraIssues: [],
    displayedJiraStatusOrder: null,
    sortedJiraIssues: [],
    setJiraConnectOpen: vi.fn(),
    handleUseJiraItem: vi.fn(),
    jiraViewMode: 'board',
    setJiraViewMode: vi.fn(),
    jiraCurrentSprint: true,
    setJiraCurrentSprint: vi.fn(),
    jiraTaskSourceContext: sourceContext,
    jiraTaskSourceScopeKey: 'content-source-scope',
    accountBackedTaskSourceHostId: 'runtime:account-jira-owner',
    providerRuntimeContextKey: 'runtime:unrelated-ui-a#0',
    setJiraRefreshNonce: vi.fn()
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: This presentation fixture supplies every field read by the Jira content branch.
  return fixture as unknown as TaskPageComposerActionsModel
}

it.each([
  { inQueryOrder: true, expected: 'APP-2,APP-1' },
  { inQueryOrder: false, expected: 'APP-1,APP-2' }
])(
  'shows board cards in query order only when the query set it ($inQueryOrder)',
  ({ inQueryOrder, expected }) => {
    const current = model(source)
    const issue = (key: string) =>
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked board reads only issue keys.
      ({ key }) as unknown as TaskPageComposerActionsModel['sortedJiraIssues'][number]
    current.displayedJiraIssues = [issue('APP-2'), issue('APP-1')]
    current.sortedJiraIssues = [issue('APP-1'), issue('APP-2')]
    current.jiraIssuesInQueryOrder = inQueryOrder
    render(<TaskPageJiraContent model={current} />)
    expect(screen.getByTestId('board-issues').textContent).toBe(expected)
  }
)

it('disables sprint filtering in linked mode while retaining its checked preference', () => {
  const current = model(source)
  current.jiraHasWorkspace = true
  const { rerender } = render(<TaskPageJiraContent model={current} />)
  expect(screen.getByRole('switch', { name: 'Current sprint' }).hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('switch', { name: 'Current sprint' }).getAttribute('aria-checked')).toBe(
    'true'
  )
  current.jiraHasWorkspace = false
  rerender(<TaskPageJiraContent model={current} />)
  expect(screen.getByRole('switch', { name: 'Current sprint' }).hasAttribute('disabled')).toBe(
    false
  )
  expect(screen.getByRole('switch', { name: 'Current sprint' }).getAttribute('aria-checked')).toBe(
    'true'
  )
})
