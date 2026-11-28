type Login = { email: string; organizationUuid?: string | null; organizationName?: string | null }

/** Missing organization IDs are not proof of a match or a mismatch. */
export function compareClaudeOrganization(
  saved: Login,
  login: Login
): 'same' | 'different' | 'unknown' {
  const expected = saved.organizationUuid?.trim()
  const observed = login.organizationUuid?.trim()
  return expected && observed ? (expected === observed ? 'same' : 'different') : 'unknown'
}

export function isDifferentClaudeLogin(saved: Login, login: Login): boolean {
  return (
    compareClaudeOrganization(saved, login) === 'different' ||
    saved.email.trim().toLowerCase() !== login.email.trim().toLowerCase()
  )
}

export function describeClaudeLogin(login: Login): string {
  return login.organizationName ? `${login.organizationName} (${login.email})` : login.email
}
