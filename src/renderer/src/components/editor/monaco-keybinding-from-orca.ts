import type * as Monaco from 'monaco-editor'
import { parseKeybinding } from '../../../../shared/keybindings/parser'

export type MonacoKeyEnums = {
  KeyCode: Readonly<Record<string, string | number>>
  KeyMod: Readonly<Record<'CtrlCmd' | 'Shift' | 'Alt' | 'WinCtrl', number>>
}

const NAMED_KEYS = new Map<string, keyof typeof Monaco.KeyCode>([
  ['ArrowLeft', 'LeftArrow'],
  ['ArrowRight', 'RightArrow'],
  ['ArrowUp', 'UpArrow'],
  ['ArrowDown', 'DownArrow'],
  ['BracketLeft', 'BracketLeft'],
  ['BracketRight', 'BracketRight'],
  ['Minus', 'Minus'],
  ['Equal', 'Equal'],
  ['Comma', 'Comma'],
  ['Period', 'Period'],
  ['Slash', 'Slash'],
  ['Backslash', 'Backslash'],
  ['Semicolon', 'Semicolon'],
  ['Quote', 'Quote'],
  ['Backquote', 'Backquote'],
  ['Enter', 'Enter'],
  ['Escape', 'Escape'],
  ['Space', 'Space'],
  ['Tab', 'Tab'],
  ['Backspace', 'Backspace'],
  ['Delete', 'Delete'],
  ['Insert', 'Insert'],
  ['PageUp', 'PageUp'],
  ['PageDown', 'PageDown'],
  ['NumpadAdd', 'NumpadAdd'],
  ['NumpadSubtract', 'NumpadSubtract']
])

function monacoKeyCodeName(key: string): string | null {
  if (/^[A-Z]$/.test(key)) {
    return `Key${key}`
  }
  if (/^[0-9]$/.test(key)) {
    return `Digit${key}`
  }
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(key)) {
    return key
  }
  return NAMED_KEYS.get(key) ?? null
}

/**
 * Converts an Orca binding such as `Mod+Shift+U` to a Monaco keybinding number, so Monaco menus can
 * show it. Returns null for bindings Monaco cannot express (double-tap, shifted symbols like `Plus`).
 */
export function monacoKeybindingFromOrca(
  binding: string,
  platform: NodeJS.Platform,
  { KeyCode, KeyMod }: MonacoKeyEnums
): number | null {
  const parsed = parseKeybinding(binding)
  if (!parsed || parsed.doubleTapModifier) {
    return null
  }
  const name = monacoKeyCodeName(parsed.key)
  const keyCode = name === null ? undefined : KeyCode[name]
  if (typeof keyCode !== 'number') {
    return null
  }
  // Monaco's CtrlCmd is Cmd on macOS and Ctrl elsewhere; WinCtrl is the other one.
  const mac = platform === 'darwin'
  let modifiers = 0
  if (parsed.mod) {
    modifiers |= KeyMod.CtrlCmd
  }
  if (parsed.meta) {
    modifiers |= mac ? KeyMod.CtrlCmd : KeyMod.WinCtrl
  }
  if (parsed.control) {
    modifiers |= mac ? KeyMod.WinCtrl : KeyMod.CtrlCmd
  }
  if (parsed.alt) {
    modifiers |= KeyMod.Alt
  }
  if (parsed.shift) {
    modifiers |= KeyMod.Shift
  }
  return modifiers | keyCode
}
