import { describe, expect, it } from 'vitest'
import { swapInheritedWorktreeTags, withInheritedWorktreeTags } from './worktree-tag-inheritance'

describe('worktree tag inheritance', () => {
  it.each([
    { primary: undefined, request: undefined, expected: [] },
    { primary: ['billing'], request: undefined, expected: ['billing'] },
    { primary: ['billing'], request: ['urgent'], expected: ['billing', 'urgent'] },
    { primary: ['billing'], request: ['Billing'], expected: ['billing'] },
    { primary: ['Automation', 'billing'], request: undefined, expected: ['billing'] },
    { primary: ['billing'], request: ['automation'], expected: ['billing', 'automation'] }
  ])('inherits $primary with request $request as $expected', ({ primary, request, expected }) => {
    expect(withInheritedWorktreeTags(primary, request)).toEqual(expected)
  })

  it.each([
    {
      name: 'swaps the old project tags for the new one and keeps user-added and shared tags',
      current: ['billing', 'mine', 'shared'],
      previous: ['billing', 'shared'],
      next: ['infra', 'shared'],
      expected: ['mine', 'shared', 'infra']
    },
    {
      name: 'keeps a tag the user removed removed when the primary gains another',
      current: ['mine'],
      previous: ['billing'],
      next: ['billing', 'infra'],
      expected: ['mine', 'infra']
    }
  ])('$name', ({ current, previous, next, expected }) => {
    expect(swapInheritedWorktreeTags(current, previous, next)).toEqual(expected)
  })
})
