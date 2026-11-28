import type { UserConfig } from 'electron-vite'
import { createRendererHmrReloadPlugin } from './renderer-hmr-reload'

/** Default to bundled dev chunks to reduce renderer requests and startup/reload time; opt out with ORCA_DEV_BUNDLED=0. */
export function withBundledRendererDev(
  config: UserConfig,
  env: NodeJS.ProcessEnv = process.env
): UserConfig {
  const renderer = config.renderer
  if (env.ORCA_DEV_BUNDLED === '0' || !renderer || typeof renderer === 'function') {
    return config
  }
  const rollupOptions = renderer.build?.rollupOptions
  const output = Array.isArray(rollupOptions?.output) ? undefined : rollupOptions?.output
  return {
    ...config,
    renderer: {
      ...renderer,
      plugins: [...(renderer.plugins ?? []), createRendererHmrReloadPlugin()],
      experimental: { ...renderer.experimental, bundledDev: true },
      build: {
        ...renderer.build,
        rollupOptions: {
          ...rollupOptions,
          // Why: chunks shared by the four HTML entries otherwise run before the React Refresh
          // preamble in the entry chunk, and the renderer fails with "can't detect preamble".
          output: { ...output, strictExecutionOrder: true }
        }
      }
    }
  }
}
