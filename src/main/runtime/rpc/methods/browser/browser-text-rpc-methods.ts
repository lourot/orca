import { TextSelection } from '../../../../../shared/rpc-contract/browser-text-selection'
import {
  buildTextSelectionExpression,
  readTextSelectionResult
} from '../../../browser/commands/browser-text-selection'
import { defineMethod } from '../../core'
import { assertRpcClipboardTextWriteWithinLimit } from '../../clipboard/rpc-clipboard-text-validation'
import {
  Fill,
  KeyboardInsert,
  Type
} from '../../../../../shared/rpc-contract/browser/browser-params'

export const BROWSER_TEXT_METHODS = [
  defineMethod({
    name: 'browser.textSelection',
    permission: 'workspace',
    share: 'not-shared',
    params: TextSelection,
    handler: async (params, { runtime, signal }) => {
      const { worktree, page, expectUrl } = params
      const result = await runtime
        .browserEval({ worktree, page, expression: buildTextSelectionExpression(params) }, signal)
        .catch(() => {
          throw new Error('Could not measure page text')
        })
      return readTextSelectionResult(result, expectUrl)
    }
  }),
  defineMethod({
    name: 'browser.fill',
    permission: 'workspace',
    share: 'not-shared',
    params: Fill,
    handler: async (params, { runtime }) => {
      await assertRpcClipboardTextWriteWithinLimit(params.value)
      return runtime.browserFill(params)
    }
  }),
  defineMethod({
    name: 'browser.type',
    permission: 'workspace',
    share: 'not-shared',
    params: Type,
    handler: async (params, { runtime }) => {
      await assertRpcClipboardTextWriteWithinLimit(params.input)
      return runtime.browserType(params)
    }
  }),
  defineMethod({
    name: 'browser.keyboardInsertText',
    permission: 'workspace',
    share: 'not-shared',
    params: KeyboardInsert,
    handler: async (params, { runtime }) => {
      await assertRpcClipboardTextWriteWithinLimit(params.text)
      return runtime.browserKeyboardInsertText(params)
    }
  })
]
