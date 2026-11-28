export const DEFAULT_TITLEBAR_APP_NAME = 'lourot/orca'
export const TITLEBAR_APP_NAME_MAX_LENGTH = 120

/** Blank names select the fork default at display time. */
export function normalizeTitlebarAppName(value: unknown): string {
  return typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, TITLEBAR_APP_NAME_MAX_LENGTH)
    : ''
}
