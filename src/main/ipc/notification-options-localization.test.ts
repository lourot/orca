import { afterEach, describe, expect, it, vi } from 'vitest'
import { UI_LANGUAGE_ENGLISH, UI_LANGUAGE_SPANISH } from '../../shared/i18n/ui-language'
import { setMainUiLanguage, translateMain } from '../i18n/main-i18n'
import { buildNotificationOptions } from './notifications/notification-options'

vi.mock('electron', () => ({ app: { getLocale: () => 'en-US' } }))

afterEach(async () => {
  await setMainUiLanguage(UI_LANGUAGE_ENGLISH)
})

describe('buildNotificationOptions localization', () => {
  it('reads the unlabelled workspace fallback from the active catalog', async () => {
    await setMainUiLanguage(UI_LANGUAGE_SPANISH)

    expect(
      buildNotificationOptions({ source: 'agent-task-complete', worktreeId: 'wt-1' }, translateMain)
    ).toEqual({ title: 'espacio de trabajo', body: '' })
  })
})
