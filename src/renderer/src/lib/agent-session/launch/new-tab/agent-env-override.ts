/** Layers a caller's env (a session fork's CODEX_HOME) over the launch defaults. */
export function withAgentEnvOverride<T extends { agentEnv?: Record<string, string> }>(
  base: T,
  override: Record<string, string> | undefined
): T {
  return override ? { ...base, agentEnv: { ...base.agentEnv, ...override } } : base
}
