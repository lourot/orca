import { edgeToEdgeKeyboardInset } from '../../platform/edge-to-edge-keyboard-inset'
import type { HostOs } from '../../platform/host-os'

export function resolveBottomDrawerKeyboardInset(input: {
  keyboardHeight: number
  bottomInset: number
  fillAvailable: boolean
  platform: HostOs
}): number {
  if (input.fillAvailable) {
    return edgeToEdgeKeyboardInset(input.keyboardHeight, input.bottomInset, input.platform)
  }
  const keyboardHeight = Math.max(0, input.keyboardHeight)
  // Content-sized sheets keep their bottom padding. Only iOS includes it in the keyboard frame.
  if (input.platform === 'ios') {
    return Math.max(0, keyboardHeight - Math.max(0, input.bottomInset))
  }
  return keyboardHeight
}
