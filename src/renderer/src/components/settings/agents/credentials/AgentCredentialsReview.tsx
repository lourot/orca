import { useAppStore } from '@/store'
import type { AgentCredentialsSnapshot } from '../../../../../../shared/agent-credentials-types'
import { Button } from '../../../ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { AgentCredentialsRun } from './AgentCredentialsSettings'

/** Everything Approve all would sign, so an edited file cannot be approved unseen. */
export function AgentCredentialsReview({
  snapshot,
  run
}: {
  snapshot: AgentCredentialsSnapshot
  run: AgentCredentialsRun
}): React.JSX.Element | null {
  const t = useTranslate()
  const repos = useAppStore((state) => state.repos)
  const review = snapshot.review
  if (!review) {
    return null
  }
  const profileName = (id: string): string =>
    snapshot.profiles.find((profile) => profile.id === id)?.name ?? id
  const repoName = (id: string): string => repos.find((repo) => repo.id === id)?.displayName ?? id
  return (
    <div className="space-y-2 rounded-md border border-destructive/40 p-3">
      <p className="text-xs text-destructive">
        {review.unparseable
          ? t(
              'components.AgentCredentialsSettings.unparseable',
              'The bindings file cannot be read. Approving starts again with no variables, profiles or project bindings.'
            )
          : t(
              'components.AgentCredentialsSettings.needsApproval',
              'These bindings were not signed on this machine (a restore, or an edit outside Orca). No agent gets credentials until you approve exactly what is listed here.'
            )}
      </p>
      <ul className="space-y-0.5 text-xs">
        {snapshot.variables.map((entry) => (
          <li key={entry.variable}>
            <span className="font-mono">{entry.variable}</span> → {entry.agent}
            {entry.sharedService
              ? ` (${t('components.AgentCredentialsSettings.sharedService', 'private server only')})`
              : ''}
          </li>
        ))}
        {Object.entries(snapshot.bindings).map(([repoId, profileId]) => (
          <li key={repoId}>
            {repoName(repoId)} → {profileName(profileId)}
          </li>
        ))}
      </ul>
      <Button
        size="sm"
        onClick={() =>
          void run(() => window.api.agentCredentials.approveBindings(review.payloadHash))
        }
      >
        {t('components.AgentCredentialsSettings.approveAll', 'Approve all')}
      </Button>
    </div>
  )
}
