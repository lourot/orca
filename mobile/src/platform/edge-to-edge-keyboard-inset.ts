import type { HostOs } from './host-os'

/** Android excludes the navigation bar from keyboard height, so restore it where safe padding is removed. */
export function edgeToEdgeKeyboardInset(
  keyboardHeight: number,
  bottomInset: number,
  platform: HostOs
): number {
  if (keyboardHeight <= 0) {
    return 0
  }
  return platform === 'android' ? keyboardHeight + Math.max(0, bottomInset) : keyboardHeight
}
