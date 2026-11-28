import { describe, expect, it } from 'vitest'
import { rendererModuleSignature } from '../build-plugins/renderer-module-signature'

describe('renderer runtime module signatures', () => {
  it.each([
    ['import quotes', 'import { one } from "a"', "import { one } from 'a'", false],
    [
      'dynamic quotes',
      'export const load=()=>import("a")',
      "export const load=()=>import('a')",
      false
    ],
    ['body', 'export function value() { return 1 }', 'export function value() { return 2 }', false],
    ['formatting', 'export const value=1', '// comment\nexport const value = 1;', false],
    [
      'types',
      'export interface Value { a: string }',
      'export interface Value { b: number }',
      false
    ],
    [
      'type imports',
      'import type { A } from "a"; export const value=1',
      'import type { B } from "b"; export const value=1',
      false
    ],
    ['type exports', 'export type { A } from "a"', 'export type { B } from "b"', false],
    [
      'JSX body',
      'export function View() { return <p>one</p> }',
      'export function View() { return <p><span>two</span></p> }',
      false
    ],
    [
      'new helper',
      'export const value=1',
      'export const value=1; export function helper() { return 2 }',
      true
    ],
    ['removed export', 'export const value=1', 'const value=1', true],
    ['renamed export', 'export const value=1', 'export const renamed=1', true],
    ['default export', 'const value=1', 'const value=1; export default value', true],
    ['binding', 'import { one } from "a"', 'import { two } from "a"', true],
    ['import target', 'import { one } from "a"', 'import { one } from "b"', true],
    ['side effect', 'import "a"', 'import "b"', true],
    [
      'dynamic target',
      'export const load=() => import("a")',
      'export const load=() => import("b")',
      true
    ],
    ['re-export', 'export { one as value } from "a"', 'export { two as value } from "a"', true],
    ['star export', 'export * from "a"', 'export * from "b"', true]
  ])('detects structural changes in %s', async (_label, before, after, changes) => {
    const first = await rendererModuleSignature(before, 'view.tsx')
    const second = await rendererModuleSignature(after, 'view.tsx')
    expect(first).toBeDefined()
    expect(second).toBeDefined()
    expect(first !== second).toBe(changes)
  })

  it('leaves malformed updates for the bundler to report', async () => {
    expect(await rendererModuleSignature('export function broken(', 'view.tsx')).toBeUndefined()
  })
})
