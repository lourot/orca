import { ListIssues, SearchIssues } from '../../../../../../shared/rpc-contract/jira/jira-params'
import { defineMethod, notShared } from '../../../core'

export const JIRA_ISSUE_LIST_METHODS = [
  defineMethod({
    name: 'jira.searchIssues',
    ...notShared('workspace'),
    params: SearchIssues,
    handler: async (params, { runtime, signal }) =>
      runtime.jiraSearchIssues(
        params.jql,
        params.limit,
        params.siteId,
        signal,
        params.strict,
        params.includeMeta
      )
  }),
  defineMethod({
    name: 'jira.listIssues',
    ...notShared('workspace'),
    params: ListIssues,
    handler: async (params, { runtime }) =>
      runtime.jiraListIssues(
        params?.filter,
        params?.limit,
        params?.siteId,
        params?.strict,
        params?.filters,
        params?.includeMeta
      )
  })
]
