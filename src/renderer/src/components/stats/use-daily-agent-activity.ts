import { useEffect, useState } from 'react'
import type { DailyAgentActivitySnapshot } from '../../../../shared/diagnostics/process-stats-types'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'

/** Read activity on the same Settings runtime as the lifetime stats. */
export function useDailyAgentActivity(environmentId: string | null, available: boolean) {
  const [snapshot, setSnapshot] = useState<DailyAgentActivitySnapshot | null>()
  const [submitting, setSubmitting] = useState(false)
  const [importFailed, setImportFailed] = useState(false)

  useEffect(() => {
    if (!available || (snapshot !== undefined && snapshot?.importStatus !== 'running')) {
      return
    }
    const controller = new AbortController()
    const read = async () => {
      try {
        const result = environmentId
          ? await callRuntimeRpc<DailyAgentActivitySnapshot | null>(
              { kind: 'environment', environmentId },
              'stats.dailyActivity',
              undefined,
              { signal: controller.signal }
            )
          : await window.api.stats.getDailyActivity()
        if (!controller.signal.aborted) {
          setSnapshot(result)
        }
      } catch {
        if (!controller.signal.aborted) {
          setSnapshot(null)
        }
      }
    }
    const timer = window.setTimeout(() => void read(), snapshot ? 1_000 : 0)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [available, environmentId, snapshot])

  /** The host admits the scan immediately and reports progress through later reads. */
  const importHistory = async () => {
    setSubmitting(true)
    setImportFailed(false)
    try {
      const result = environmentId
        ? await callRuntimeRpc<DailyAgentActivitySnapshot | null>(
            { kind: 'environment', environmentId },
            'stats.importDailyActivity'
          )
        : await window.api.stats.importDailyActivity()
      setSnapshot(result)
    } catch {
      setImportFailed(true)
    } finally {
      setSubmitting(false)
    }
  }

  return {
    snapshot: available ? snapshot : null,
    importing: submitting || snapshot?.importStatus === 'running',
    importFailed: importFailed || snapshot?.importStatus === 'failed',
    importHistory
  }
}
