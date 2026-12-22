import { SelectionWorkspace } from '../../../../shared/rpc-contract/browser-text-selection'
import type { RpcRequest } from '../core'

/** A phone's text measure must name its workspace; without it the request would fall to the desktop's own pages. */
export function isTextSelectionWithoutWorkspace(request: RpcRequest): boolean {
  return (
    request.method === 'browser.textSelection' &&
    !SelectionWorkspace.safeParse(request.params).success
  )
}
