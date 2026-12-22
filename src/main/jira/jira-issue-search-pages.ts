import type { JiraIssue } from '../../shared/jira/jira-types'
import type { JiraIssueListResult } from '../../shared/jira/jira-issue-list-limit'
import { apiBasePath, jiraRequest, type JiraClientForSite } from './authenticated-request'
import { ISSUE_LIST_FIELDS, mapJiraIssue, type JiraAgileFieldIds } from './jira-issue-mapping'
import { agileFieldIdList } from './jira-agile-fields'
import { readApproximateCount } from './jira-issue-list-meta'
import { asFiniteNumber, type JiraSearchResponse } from './jira-record-pages'

// Jira Cloud returns at most 100 issues per page when fields are requested.
const SEARCH_PAGE_SIZE = 100

/**
 * One JQL search, paged up to `limit`: Cloud by page token, Server/DC by `startAt`. A deadline that
 * expires mid-paging returns the pages already read as a truncated prefix.
 */
export async function searchIssuesForClient(
  entry: JiraClientForSite,
  jql: string,
  limit: number,
  agileFields: JiraAgileFieldIds,
  signal: AbortSignal,
  deadlineExpired: () => boolean,
  collectPages = false
): Promise<JiraIssueListResult> {
  // Server/DC only has the classic /search resource; /search/jql is Cloud-only.
  const isServer = entry.site.authType === 'server'
  const searchPath = isServer ? `${apiBasePath(entry.site)}/search` : '/rest/api/3/search/jql'
  const issues: JiraIssue[] = []
  const seenTokens = new Set<string>()
  let nextPageToken: string | undefined
  for (let page = 0; page < 100; page += 1) {
    const requested = Math.min(limit - issues.length, SEARCH_PAGE_SIZE)
    let result: JiraSearchResponse
    try {
      result = await jiraRequest<JiraSearchResponse>(entry, searchPath, {
        method: 'POST',
        body: JSON.stringify({
          jql,
          maxResults: requested,
          fields: [...ISSUE_LIST_FIELDS, ...agileFieldIdList(agileFields)],
          ...(isServer && issues.length > 0 ? { startAt: issues.length } : {}),
          ...(nextPageToken ? { nextPageToken } : {})
        }),
        signal
      })
    } catch (error) {
      // Why: the shared deadline expired mid-paging; the pages already read are still a valid prefix.
      if (deadlineExpired() && issues.length > 0) {
        return { issues, truncated: true }
      }
      throw error
    }
    if (collectPages && !Array.isArray(result.issues)) {
      throw new Error('Jira returned an invalid issue page.')
    }
    const pageIssues = result.issues ?? []
    issues.push(
      ...pageIssues.map((issue) => mapJiraIssue(entry.site, issue, undefined, agileFields))
    )
    // Classic search pages by offset and reports a total instead of page tokens.
    const total = isServer ? (asFiniteNumber(result.total) ?? undefined) : undefined
    if (issues.length >= limit || result.isLast === true) {
      const truncated =
        result.isLast !== true &&
        (isServer ? total === undefined || total > limit : Boolean(result.nextPageToken))
      if (!truncated) {
        return { issues: issues.slice(0, limit), truncated }
      }
      if (isServer) {
        return { issues: issues.slice(0, limit), truncated, ...(total ? { total } : {}) }
      }
      const approximate = collectPages ? undefined : await readApproximateCount(entry, jql, signal)
      return {
        issues: issues.slice(0, limit),
        truncated,
        ...(approximate === undefined ? {} : { total: approximate, totalIsApproximate: true })
      }
    }
    if (isServer) {
      // Why: without a total, a page shorter than requested is the end; an empty page is not required.
      const reachedEnd =
        total === undefined ? pageIssues.length < requested : issues.length >= total
      if (pageIssues.length === 0 || reachedEnd) {
        return { issues, truncated: false }
      }
      continue
    }
    if (!result.nextPageToken) {
      if (collectPages && result.isLast === false) {
        throw new Error('Jira returned an incomplete issue page.')
      }
      return { issues: issues.slice(0, limit), truncated: false }
    }
    if (typeof result.nextPageToken !== 'string' || seenTokens.has(result.nextPageToken)) {
      throw new Error('Jira returned an invalid or repeated issue page token.')
    }
    nextPageToken = result.nextPageToken
    seenTokens.add(nextPageToken)
  }
  throw new Error('Jira issue search exceeded the page limit. Select a project with JQL instead.')
}
