import { describe, it, expect } from 'vitest'
import { canAnnotateEditorSurface } from './view-mode/editor-panel-file-mode'

describe('canAnnotateEditorSurface', () => {
  // Why: the gate used to be `language === 'markdown'`, which silently blocked
  // notes on every other text file. Nothing else would catch that coming back.
  it('allows any text language and blocks only a notebook source view', () => {
    expect(canAnnotateEditorSurface(true, false)).toBe(true)
    expect(canAnnotateEditorSurface(true, true)).toBe(false)
  })

  it('stays off when the caller disabled annotations', () => {
    expect(canAnnotateEditorSurface(false, false)).toBe(false)
  })
})
