import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { JiraClientForSite } from './authenticated-request'

const { getClients, jiraRequest, clearToken } = vi.hoisted(() => ({
  getClients: vi.fn(),
  jiraRequest: vi.fn(),
  clearToken: vi.fn()
}))
vi.mock('./client', () => ({ getClients, clearToken, isAuthError: () => false }))
vi.mock('./authenticated-request', () => ({
  apiBasePath: (site: { authType?: string }) =>
    site.authType === 'server' ? '/rest/api/2' : '/rest/api/3',
  jiraRequest,
  JiraApiError: class extends Error {}
}))
vi.mock('./jira-agile-fields', () => ({
  getAgileFieldIds: async () => ({}),
  agileFieldIdList: () => []
}))
vi.mock('./request-queue', () => ({ acquire: vi.fn(), release: vi.fn() }))

function site(id: string, authType: 'cloud' | 'server' = 'cloud'): JiraClientForSite {
  return {
    site: {
      id,
      authType,
      siteUrl: 'https://jira.example.com',
      email: '',
      displayName: id,
      accountId: 'me'
    },
    authorization: 'fixture'
  }
}

function issue(key: string, done: boolean, resolved: boolean, updated = '2020-01-01') {
  return {
    id: key,
    key,
    fields: {
      summary: key,
      updated,
      status: {
        name: done ? 'Complete' : 'Reopened',
        statusCategory: { key: done ? 'done' : 'indeterminate' }
      },
      resolution: resolved ? { name: 'Fixed' } : null
    }
  }
}

describe('Jira preset filters', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getClients.mockReturnValue([site('cloud')])
    jiraRequest.mockReset()
  })

  it('follows Cloud page tokens past one page, asking for at most 100 issues per page', async () => {
    const pageSizes: number[] = []
    jiraRequest.mockImplementation(async (_entry, _path, init) => {
      const body = JSON.parse(init.body)
      pageSizes.push(body.maxResults)
      const page = pageSizes.length
      return {
        issues: Array.from({ length: page < 3 ? 100 : 30 }, (_, index) =>
          issue(`P${page}-${index}`, false, false)
        ),
        ...(page < 3 ? { nextPageToken: `t${page}` } : { isLast: true })
      }
    })
    const { listIssues } = await import('./jira-issue-search')
    await expect(listIssues('assigned', 1000, 'cloud')).resolves.toHaveLength(230)
    expect(pageSizes).toEqual([100, 100, 100])
  })

  it('pages Server/DC classic search by offset until it reaches the total', async () => {
    getClients.mockReturnValue([site('server', 'server')])
    const offsets: (number | undefined)[] = []
    jiraRequest.mockImplementation(async (_entry, _path, init) => {
      const body = JSON.parse(init.body)
      offsets.push(body.startAt)
      const count = body.startAt === undefined ? 100 : 50
      return {
        total: 150,
        issues: Array.from({ length: count }, (_, index) =>
          issue(`S${offsets.length}-${index}`, false, false)
        )
      }
    })
    const { listIssues } = await import('./jira-issue-search')
    await expect(listIssues('assigned', 1000, 'server')).resolves.toHaveLength(150)
    expect(offsets).toEqual([undefined, 100])
  })
})
