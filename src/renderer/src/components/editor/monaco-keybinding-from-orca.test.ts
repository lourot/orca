import { describe, expect, it } from 'vitest'
import { monacoKeybindingFromOrca } from './monaco-keybinding-from-orca'

// Values copied from monaco-editor's standalone KeyCode enum and KeyMod class.
const MONACO = {
  KeyCode: { KeyU: 51, Digit1: 22, F7: 65, LeftArrow: 15, BracketLeft: 92 },
  KeyMod: { CtrlCmd: 2048, Shift: 1024, Alt: 512, WinCtrl: 256 }
}

describe('monacoKeybindingFromOrca', () => {
  it.each([
    ['Mod+Shift+U', 'darwin', 2048 + 1024 + 51],
    ['Mod+Shift+U', 'linux', 2048 + 1024 + 51],
    ['Cmd+1', 'darwin', 2048 + 22],
    ['Ctrl+1', 'darwin', 256 + 22],
    ['Ctrl+1', 'win32', 2048 + 22],
    ['Cmd+1', 'linux', 256 + 22],
    ['Alt+ArrowLeft', 'win32', 512 + 15],
    ['Shift+F7', 'darwin', 1024 + 65],
    ['Mod+[', 'linux', 2048 + 92]
  ] as const)(
    'maps %s on %s to Monaco CtrlCmd/WinCtrl by platform',
    (binding, platform, expected) => {
      expect(monacoKeybindingFromOrca(binding, platform, MONACO)).toBe(expected)
    }
  )

  it('returns null for bindings Monaco cannot express', () => {
    expect(monacoKeybindingFromOrca('DoubleTap+Shift', 'darwin', MONACO)).toBeNull()
    expect(monacoKeybindingFromOrca('Mod+Plus', 'darwin', MONACO)).toBeNull()
    expect(monacoKeybindingFromOrca('not a binding', 'darwin', MONACO)).toBeNull()
  })
})
