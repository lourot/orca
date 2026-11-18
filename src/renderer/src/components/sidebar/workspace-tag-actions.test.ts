import { describe, expect, it } from 'vitest'
import {
  collectWorkspaceTags,
  countAtTagLimit,
  getTagSelectionState,
  planTagToggle
} from './workspace-tag-actions'

const api = { id: 'api', tags: ['Billing', 'backend'] }
const web = { id: 'web', tags: ['billing'] }
const docs = { id: 'docs' }
const full = { id: 'full', tags: Array.from({ length: 32 }, (_, index) => `t${index}`) }

function tagsById(updates: { workspace: { id: string }; tags: string[] }[]) {
  return Object.fromEntries(updates.map((update) => [update.workspace.id, update.tags]))
}

describe('workspace tag actions', () => {
  it('collects each tag once, alphabetically, with how many workspaces use it', () => {
    expect(collectWorkspaceTags([web, api, docs])).toEqual([
      { tag: 'backend', count: 1 },
      { tag: 'Billing', count: 2 }
    ])
    expect(collectWorkspaceTags([docs])).toEqual([])
  })

  it('reports all, some, or none across a selection, ignoring case', () => {
    expect(getTagSelectionState([api, web], 'BILLING')).toBe('all')
    expect(getTagSelectionState([api, web], 'backend')).toBe('some')
    expect(getTagSelectionState([docs], 'backend')).toBe('none')
  })

  it('toggle adds the tag to every selected workspace that lacks it', () => {
    expect(tagsById(planTagToggle([api, docs], 'backend'))).toEqual({ docs: ['backend'] })
  })

  it('toggle removes the tag from all when every selected workspace has it', () => {
    expect(tagsById(planTagToggle([api, web], 'billing'))).toEqual({ api: ['backend'], web: [] })
  })

  it('toggle ignores a blank tag', () => {
    expect(planTagToggle([docs], '   ')).toEqual([])
  })

  it('toggle skips workspaces already at the tag limit and counts them', () => {
    expect(tagsById(planTagToggle([full, docs], 'extra'))).toEqual({ docs: ['extra'] })
    expect(countAtTagLimit([full, docs], 'extra')).toBe(1)
    expect(countAtTagLimit([full], 't0')).toBe(0)
  })
})
