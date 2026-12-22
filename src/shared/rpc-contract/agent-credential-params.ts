import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const AgentCredentialBindingRequestParams = lazyZodSchema(() =>
  z.object({
    repo: z.string().trim().min(1).max(1024),
    /** Profile id or exact name; `null` or `none` unbinds. */
    profile: z.string().trim().min(1).max(512).nullable()
  })
)
