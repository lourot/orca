import { translate } from '@/i18n/i18n'
import { Button } from '../ui/button'
import { DailyAgentActivityCharts } from './DailyAgentActivityCharts'
import { useDailyAgentActivity } from './use-daily-agent-activity'

/** Place activity above provider analytics and keep import feedback with its charts. */
export function DailyAgentActivityPane({
  environmentId,
  available
}: {
  environmentId: string | null
  available: boolean
}): React.JSX.Element {
  const { snapshot, importing, importFailed, importHistory } = useDailyAgentActivity(
    environmentId,
    available
  )
  return (
    <section className="space-y-3 rounded-lg border border-border/60 bg-card/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">
          {translate('auto.stats.dailyActivity.title', 'Daily agent activity')}
        </h3>
        {snapshot?.historySince ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={importing}
            onClick={() => void importHistory()}
          >
            {snapshot.estimate
              ? translate('auto.stats.dailyActivity.refresh', 'Refresh historical estimates')
              : translate('auto.stats.dailyActivity.import', 'Import historical estimates')}
          </Button>
        ) : null}
      </div>
      {snapshot === undefined ? (
        <p role="status" className="text-xs text-muted-foreground">
          {translate('auto.stats.dailyActivity.loading', 'Loading daily activity…')}
        </p>
      ) : snapshot === null ? (
        <p className="text-xs text-muted-foreground">
          {translate(
            'auto.stats.dailyActivity.unavailable',
            'Daily activity is unavailable on this host.'
          )}
        </p>
      ) : (
        <>
          {snapshot.historySince ? (
            <p className="text-xs text-muted-foreground">
              {translate(
                'auto.stats.dailyActivity.historyCoverage',
                'Historical estimates use timed turns from retained Claude and Codex transcripts for known workspaces. Dashed bars are estimates. Blank dates have missing data.'
              )}
            </p>
          ) : null}
          {importing ? (
            <p role="status" className="text-xs text-muted-foreground">
              {translate('auto.stats.dailyActivity.importing', 'Reading transcript timing…')}
            </p>
          ) : importFailed ? (
            <p role="status" className="text-xs text-destructive">
              {translate(
                'auto.stats.dailyActivity.importFailed',
                'Could not import historical estimates. Try again.'
              )}
            </p>
          ) : snapshot.estimate?.incomplete ? (
            <p role="status" className="text-xs text-muted-foreground">
              {translate(
                'auto.stats.dailyActivity.importIncomplete',
                'Some transcript records were unavailable or unreadable.'
              )}
            </p>
          ) : snapshot.estimate && snapshot.estimate.days.length === 0 ? (
            <p role="status" className="text-xs text-muted-foreground">
              {translate(
                'auto.stats.dailyActivity.noEstimates',
                'No timed turns were found for this history.'
              )}
            </p>
          ) : null}
          <DailyAgentActivityCharts snapshot={snapshot} />
        </>
      )}
    </section>
  )
}
