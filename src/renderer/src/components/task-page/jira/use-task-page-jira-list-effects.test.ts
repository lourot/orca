// @vitest-environment happy-dom
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TaskPageLinearCollectionEffectsModel } from '../linear/projects/use-task-page-linear-collection-effects'
import { useTaskPageJiraListEffects } from './listing/use-task-page-jira-list-effects'

const listJiraIssues = vi.fn().mockResolvedValue([])
const searchJiraIssues = vi.fn().mockResolvedValue([])

function createModel(): TaskPageLinearCollectionEffectsModel {
  const model = {
    settings: null,
    setTaskResumeState: vi.fn(),
    searchJiraIssues,
    listJiraIssues,
    searchJiraIssueList: async (...args: unknown[]) => ({
      issues: await searchJiraIssues(...args),
      truncated: false
    }),
    listJiraIssueList: async (...args: unknown[]) => ({
      issues: await listJiraIssues(...args),
      truncated: false
    }),
    jiraConnected: true,
    selectedJiraSiteId: 'site-1',
    taskSource: 'jira',
    jiraTaskSourceContext: null,
    jiraHasWorkspace: false,
    linkedJiraIssueRefs: [],
    linkedJiraIssueRefsSignature: '[]',
    jiraTaskSourceScopeKey: 'fixture',
    jiraSearchPersistReadyRef: { current: true },
    taskResumeApplied: true,
    selectedJiraIssueKey: null,
    setSelectedJiraIssueKey: vi.fn(),
    selectedJiraIssueFallback: null,
    setSelectedJiraIssueFallback: vi.fn(),
    setJiraIssues: vi.fn(),
    setJiraIssuesInQueryOrder: vi.fn(),
    setJiraIssueListMeta: vi.fn(),
    setJiraLoading: vi.fn(),
    setJiraError: vi.fn(),
    setJiraErrorDetailsOpen: vi.fn(),
    setJiraJqlRejection: vi.fn(),
    jiraSearchInput: '',
    appliedJiraSearch: '',
    setAppliedJiraSearch: vi.fn(),
    activeJiraPreset: 'assigned',
    jiraCurrentSprint: false,
    jiraProjectFilter: null,
    jiraRefreshNonce: 0,
    jiraActiveSavedFilterId: null,
    jiraSavedFilters: [],
    jiraSavedFiltersLoading: false,
    selectedJiraStatuses: [],
    jiraQuickFiltersLoading: false,
    setJiraStatusCatalog: vi.fn(),
    setJiraProjectStatusOrder: vi.fn(),
    displayedJiraIssues: []
  }
  // SAFETY: the hook only reads the Jira fields above; the preceding pipeline model is intentionally not constructed in this isolated wiring test.
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the partial fixture intentionally models only fields read by this hook.
  return model as unknown as TaskPageLinearCollectionEffectsModel
}

describe('useTaskPageJiraListEffects refresh wiring', () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
    listJiraIssues.mockResolvedValue([])
    searchJiraIssues.mockResolvedValue([])
  })

  it.each([
    {
      path: 'typed JQL with ORDER BY under a project filter',
      search: 'assignee = currentUser() ORDER BY priority DESC, updated DESC',
      project: true,
      expected: true
    },
    { path: 'typed JQL without ORDER BY', search: 'assignee = currentUser()', expected: false },
    { path: 'plain text', search: 'fix login', expected: false },
    {
      path: 'JQL with ORDER BY that Jira rejects, shown as text matches',
      search: 'project = NOPE ORDER BY priority DESC',
      rejected: true,
      expected: false
    },
    { path: 'a preset on the host list', search: '', expected: true },
    { path: 'linked issues', search: '', linked: true, expected: false }
  ])(
    'reports whether the board can keep the query order for $path',
    async ({ search, project, rejected, linked, expected }) => {
      const model = createModel()
      model.appliedJiraSearch = search
      if (project) {
        model.jiraProjectFilter = { siteId: 'site-1', id: '10000', key: 'APP', name: 'App' }
      }
      if (linked) {
        model.jiraHasWorkspace = true
        model.linkedJiraIssueRefs = [{ key: 'APP-1', siteId: 'site-1' }]
        model.linkedJiraIssueRefsSignature = JSON.stringify(model.linkedJiraIssueRefs)
      }
      if (rejected) {
        searchJiraIssues.mockRejectedValueOnce(
          new Error("Error 400: The value 'NOPE' does not exist.")
        )
      }
      renderHook(() => useTaskPageJiraListEffects(model))
      await waitFor(() => expect(model.setJiraIssuesInQueryOrder).toHaveBeenCalled())
      expect(model.setJiraIssuesInQueryOrder).toHaveBeenLastCalledWith(expected)
      if (!linked) {
        // A failed load also reports false, so these rows must reach the success path.
        expect(model.setJiraError).toHaveBeenLastCalledWith(null)
      }
    }
  )
})
