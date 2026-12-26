import { compareAppVersions, isValidAppVersion } from '../../app-lifecycle/identity/app-version'

// These releases drop a bare --prompt (submitted before agent/model load); 2.0.19 fixed it upstream.
export const OPENCODE_NATIVE_PROMPT_VERSIONS = [
  '2.0.12',
  '2.0.13',
  '2.0.14',
  '2.0.15',
  '2.0.16',
  '2.0.17',
  '2.0.18'
] as const

// From this real-CLI-verified release (same major), --prompt submits before the location's plugins add the
// config's providers, so the session pins a fallback model (upstream #66110); Orca's plugin waits instead.
export const OPENCODE_PROVIDER_RACE_PROMPT_FLOOR = [2, 4, 6] as const

/** True for releases whose startup prompt Orca must deliver through its plugin, not native --prompt. */
export function isOpenCodePluginPromptVersion(version: string | null | undefined): boolean {
  if (OPENCODE_NATIVE_PROMPT_VERSIONS.some((supported) => supported === version)) {
    return true
  }
  const parts = version
    ?.match(/^(\d+)\.(\d+)\.(\d+)$/)
    ?.slice(1)
    .map(Number)
  const [major, minor, patch] = OPENCODE_PROVIDER_RACE_PROMPT_FLOOR
  return (
    parts !== undefined &&
    parts[0] === major &&
    (parts[1] > minor || (parts[1] === minor && parts[2] >= patch))
  )
}

export type OpenCodeCliCapabilities = {
  version: string | null
  pluginApi: 'v1' | 'v2' | 'unknown'
  promptMode: 'submit' | 'prefill' | 'unknown'
  v1SessionPolicyFiltersTools: boolean
}

export function parseOpenCodeCliVersion(output: string | null | undefined): string | null {
  const version = output
    ?.trim()
    .match(/^(?:opencode\s+)?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/i)?.[1]
  return version && isValidAppVersion(version) ? version : null
}

export function getOpenCodeCliCapabilities(
  output: string | null | undefined
): OpenCodeCliCapabilities {
  const version = parseOpenCodeCliVersion(output)
  const major = version?.split('.')[0]
  return {
    version,
    pluginApi: major === '1' ? 'v1' : major === '2' ? 'v2' : 'unknown',
    v1SessionPolicyFiltersTools:
      major === '1' && version !== null && compareAppVersions(version, '1.3.0') >= 0,
    promptMode:
      major === '1' ? 'submit' : isOpenCodePluginPromptVersion(version) ? 'prefill' : 'unknown'
  }
}
