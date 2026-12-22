import type { AutomationRunStatus } from '../../../shared/automations/history/automation-run'

/** A repeated skip folds into the latest row only with a matching status; guard skips name theirs. */
export function canFoldRepeatedSkip(
  latestStatus: AutomationRunStatus,
  status: AutomationRunStatus | undefined
): boolean {
  return status
    ? latestStatus === status
    : latestStatus === 'skipped_unavailable' || latestStatus === 'skipped_missed'
}

/** A launch's credential stamp, kept only in its bounded token form. */
export function credentialStampField(stamp: unknown): { credentialStamp?: string } {
  return typeof stamp === 'string' && /^[\w:.-]{1,200}$/.test(stamp)
    ? { credentialStamp: stamp }
    : {}
}
