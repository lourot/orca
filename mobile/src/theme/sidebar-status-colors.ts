import type { WORKSPACE_STATUS_COLOR_IDS } from '../../../src/shared/workspace-statuses'
import { paletteForScheme, type MobileColorScheme } from './mobile-theme'

// Desktop workspace-status.ts uses a solid swatch and separate light/dark outline tones.
const swatches = {
  blue: ['#2b7fff', '#155dfc', '#8ec5ff'],
  sky: ['#00a6f4', '#0084d1', '#74d4ff'],
  violet: ['#8e51ff', '#7f22fe', '#c4b4ff'],
  amber: ['#fe9a00', '#bb4d00', '#fee685'],
  emerald: ['#00bc7d', '#007a55', '#a4f4cf'],
  rose: ['#ff2056', '#ec003f', '#ffa1ad'],
  zinc: ['#71717b', '#52525c', '#d4d4d8'],
  neutral: null,
  'conductor-done': '#c7a594',
  'conductor-review': '#16a34a',
  'conductor-progress': '#d4a300'
} as const satisfies Record<
  (typeof WORKSPACE_STATUS_COLOR_IDS)[number],
  readonly [string, string, string] | string | null
>
const byName = new Map<string, (typeof swatches)[keyof typeof swatches]>(Object.entries(swatches))

export function workflowDotColor(
  id: string | undefined,
  filled: boolean,
  scheme: MobileColorScheme
) {
  const swatch = byName.get(id ?? '')
  if (!swatch) {
    return paletteForScheme(scheme).textSecondary
  }
  return typeof swatch === 'string' ? swatch : swatch[filled ? 0 : scheme === 'dark' ? 2 : 1]
}

export const activityColors = {
  working: '#f0b100',
  done: swatches.emerald[0],
  failed: '#fb2c36',
  unconfirmed: swatches.amber[0],
  idle: 'rgba(115,115,115,0.4)'
}
export function questionColor(scheme: MobileColorScheme) {
  return scheme === 'dark' ? '#ff6900' : '#f54a00'
}
