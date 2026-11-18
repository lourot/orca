import { withTimeout } from '../../shared/promise-timeout-fallback'
import { startSpan } from '../observability/tracer'

/** Arm and teardown scripts are tiny; anything slower is a load that may never stop. */
export const GRAB_MODE_SCRIPT_TIMEOUT_MS = 5_000
/** A guest that stopped compositing can leave capturePage pending forever. */
export const GRAB_CAPTURE_TIMEOUT_MS = 3_000

export type GrabAwaitStep =
  | 'set-grab-mode'
  | 'capture-overlay-script'
  | 'capture'
  | 'viewport-width'

const TIMED_OUT = Symbol('grab-await-timed-out')

/**
 * Settles with `fallback` when `promise` rejects or outlives `timeoutMs`, and records a timeout in
 * the main trace so a stuck picker leaves evidence.
 */
export async function settleGrabAwait<T>(
  promise: Promise<T>,
  fallback: T,
  step: GrabAwaitStep,
  timeoutMs: number
): Promise<T> {
  const result = await withTimeout<T | typeof TIMED_OUT>(
    promise.catch(() => fallback),
    timeoutMs,
    TIMED_OUT
  )
  if (result !== TIMED_OUT) {
    return result
  }
  const message = `${step} did not settle within ${timeoutMs}ms`
  startSpan('browser.grab.await-timeout', { attributes: { step, timeoutMs } }).fail(message)
  console.warn(`[browser-grab] ${message}`)
  return fallback
}
