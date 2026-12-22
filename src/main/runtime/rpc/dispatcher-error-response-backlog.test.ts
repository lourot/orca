import { describe, expect, it } from 'vitest'
import { BacklogNotSavedError } from '../../backlog/backlog-save-outcome'
import { BACKLOG_NOT_SAVED_CODE } from '../../../shared/backlog-types'
import { mapDispatcherError } from './responses/dispatcher-error-response'

describe('mapDispatcherError for Backlog saves', () => {
  // The Backlog editor offers a retry only when this code survives the RPC; mapped away, it would lock.
  it('passes a Backlog save refused before writing through with its code', () => {
    expect(
      mapDispatcherError(
        { id: 'req_1', authToken: 'token', method: 'backlog.updateTask', params: {} },
        { runtimeId: 'runtime-1' },
        new BacklogNotSavedError('Task is locked')
      )
    ).toMatchObject({
      ok: false,
      error: { code: BACKLOG_NOT_SAVED_CODE, message: 'Task is locked' }
    })
  })
})
