import { resolve } from 'node:path'
import { normalizePath, type NormalizedHotChannelClient, type Plugin } from 'vite'
import { rendererModuleSignature } from './renderer-module-signature'

const CLIENT_PATH = '/@orca/renderer-hmr-reload'
const CLIENT_ID = '\0orca:renderer-hmr-reload'
const RELOAD_EVENT = 'orca:bundled-dev:reload'
const READY_EVENT = 'orca:bundled-dev:guard-ready'

/** Keeps bundled patches with changed runtime edges out of an already running renderer. */
export function createRendererHmrReloadPlugin(projectRoot = process.cwd()): Plugin {
  const root = `${normalizePath(resolve(projectRoot))}/`
  const sources = new Map<string, string>()
  const clients = new Map<NormalizedHotChannelClient, () => void>()
  let structuralVersion = 0
  let reason = ''

  function projectModule(id: string): boolean {
    return id.startsWith(root) && !id.includes('/node_modules/') && /\.[cm]?[jt]sx?$/.test(id)
  }

  return {
    name: 'orca-renderer-hmr-reload',
    apply: 'serve',
    enforce: 'pre',
    resolveId(id) {
      return id === CLIENT_PATH ? CLIENT_ID : null
    },
    load(id) {
      if (id !== CLIENT_ID) {
        return null
      }
      return `if (import.meta.hot) {
  import.meta.hot.on(${JSON.stringify(RELOAD_EVENT)}, ({ reason }) => {
    import.meta.hot.send('vite:bundled-dev:reload-needed', { reason });
  });
  import.meta.hot.send(${JSON.stringify(READY_EVENT)});
}`
    },
    transformIndexHtml: {
      order: 'pre',
      handler() {
        return [
          { tag: 'script', attrs: { type: 'module', src: CLIENT_PATH }, injectTo: 'head-prepend' }
        ]
      }
    },
    async transform(source, id) {
      const key = normalizePath(id)
      const file = key.split('?')[0]
      if (!projectModule(file)) {
        return
      }
      const previous = sources.get(key)
      if (previous !== undefined && previous !== source) {
        const commonJs = /\.c[jt]s$/.test(file)
        const [before, after] = commonJs
          ? [previous, source]
          : await Promise.all([
              rendererModuleSignature(previous, file),
              rendererModuleSignature(source, file)
            ])
        // Leave syntax-error reporting and recovery to the bundler.
        if (after === undefined) {
          return
        }
        if (before !== after) {
          structuralVersion++
          reason = `${commonJs ? 'CommonJS changed' : 'runtime imports or exports changed'} in ${file.slice(root.length)}`
        }
      }
      sources.set(key, source)
    },
    watchChange(id, change) {
      const file = normalizePath(id)
      const knownFile =
        sources.has(file) || [...sources.keys()].some((key) => key.split('?')[0] === file)
      // Rolldown can report an existing file update as "create".
      if (
        projectModule(file) &&
        ((change.event === 'create' && !knownFile) || (change.event === 'delete' && knownFile))
      ) {
        structuralVersion++
        reason = `renderer module ${change.event === 'create' ? 'created' : 'deleted'}: ${file.slice(root.length)}`
        if (change.event === 'delete') {
          for (const key of sources.keys()) {
            if (key.split('?')[0] === file) {
              sources.delete(key)
            }
          }
        }
      }
    },
    configureServer(server) {
      const hot = server.environments.client.hot
      const connect = (_data: unknown, client: NormalizedHotChannelClient) => {
        if (clients.has(client)) {
          return
        }
        const connectedVersion = structuralVersion
        const send = client.send.bind(client)
        let reloadPending = false
        // Bundled Vite 8.4 bypasses hotUpdate; its per-client channel is the pre-apply gate.
        client.send = (payload, data?: unknown) => {
          if (typeof payload === 'string') {
            send(payload, data)
            return
          }
          if (payload.type === 'bundled-dev-update') {
            if (reloadPending) {
              return
            }
            if (connectedVersion !== structuralVersion) {
              reloadPending = true
              server.config.logger.info(`[orca] renderer reload: ${reason}`, { timestamp: true })
              send(RELOAD_EVENT, { reason })
              return
            }
          }
          send(payload)
        }
        clients.set(client, () => {
          client.send = send
        })
      }
      const disconnect = (_data: unknown, client: NormalizedHotChannelClient) => {
        clients.get(client)?.()
        clients.delete(client)
      }
      // Workers have no HTML reload bridge and must keep Vite's normal update path.
      hot.on(READY_EVENT, connect)
      hot.on('vite:client:disconnect', disconnect)
      server.httpServer?.once('close', () => {
        hot.off(READY_EVENT, connect)
        hot.off('vite:client:disconnect', disconnect)
        for (const restore of clients.values()) {
          restore()
        }
        clients.clear()
        sources.clear()
      })
    }
  }
}
