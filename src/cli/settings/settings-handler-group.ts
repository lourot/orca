import type { HandlerGroup } from '../dispatch/handler-group-manifest'

export const SETTINGS_HANDLER_GROUP: HandlerGroup = {
  name: 'settings',
  keys: ['settings list', 'settings get', 'settings set', 'settings unset'],
  load: async () => (await import('./settings.js')).SETTINGS_HANDLERS
}
