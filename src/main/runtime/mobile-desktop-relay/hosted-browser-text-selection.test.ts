import { describe, expect, it } from 'vitest'
import { MOBILE_RPC_METHOD_ROUTES } from '../rpc/server/runtime-rpc-mobile-method-routing'
import { localHostedBrowserPageRequest } from './hosted-browser-page-route'

describe('phone text selection on a client-hosted browser page', () => {
  it('only measures text locally for the environment owning the page, never through browser.eval', () => {
    const params = {
      page: 'p',
      expectUrl: 'https://example.test/',
      kind: 'word',
      point: { x: 10, y: 15 }
    }
    const request = {
      id: 'measure',
      authToken: 'test',
      method: 'browser.textSelection',
      params: { ...params, worktree: 'id:remote' }
    }
    const ownsPage = (environment: string, page: string) => environment === 'env-1' && page === 'p'
    expect(MOBILE_RPC_METHOD_ROUTES.get(request.method)).toBe('execution-host')
    expect(MOBILE_RPC_METHOD_ROUTES.has('browser.eval')).toBe(false)
    expect(localHostedBrowserPageRequest(request, 'env-1', ownsPage)?.params).toEqual(params)
    expect(localHostedBrowserPageRequest(request, 'env-2', ownsPage)).toBeNull()
  })
})
