import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

const SettingsKeyName = z.string().trim().min(1).max(128)

export const SettingsReadParams = lazyZodSchema(() =>
  z.object({
    /** Omitted: every key the CLI may read. */
    keys: z.array(SettingsKeyName).max(1000).optional()
  })
)

export const SettingsSetKeyParams = lazyZodSchema(() =>
  z
    .object({
      key: SettingsKeyName,
      /** One entry of a record-typed key. */
      path: z.string().min(1).max(512).optional(),
      value: z.unknown().optional(),
      /** Puts the default back, or removes the record entry named by `path`. */
      unset: z.literal(true).optional()
    })
    .refine((params) => (params.unset === true) !== (params.value !== undefined), {
      message: 'Pass either a value or unset.'
    })
)
