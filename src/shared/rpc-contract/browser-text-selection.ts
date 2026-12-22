import * as z from 'zod'
import { isAbsoluteBrowserUrl } from '../browser/client-hosting/browser-expected-url'

const point = z.strictObject({ x: z.number().nonnegative(), y: z.number().nonnegative() })
export const SelectionWorkspace = z.object({ worktree: z.string().regex(/^id:\S/) })
const target = {
  page: z.string().trim().min(1).max(512),
  worktree: SelectionWorkspace.shape.worktree.optional(),
  expectUrl: z.string().refine(isAbsoluteBrowserUrl)
}
const adjustment = { ...target, fixed: point, moving: point, documentTime: z.number().positive() }
export const TextSelection = z.discriminatedUnion('kind', [
  z.strictObject({ ...target, kind: z.literal('word'), point }),
  z.strictObject({ ...adjustment, kind: z.literal('range') }),
  z.strictObject({
    ...adjustment,
    kind: z.literal('step'),
    direction: z.union([z.literal(-1), z.literal(1)])
  })
])
export type TextSelectionRequest = z.infer<typeof TextSelection>
export const MAX_SELECTION_BYTES = 16 * 1024
export const MAX_SELECTION_RECTS = 256
export const textSelectionReply = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('hit'),
    text: z
      .string()
      .min(1)
      .max(MAX_SELECTION_BYTES)
      .refine((value) => new TextEncoder().encode(value).length <= MAX_SELECTION_BYTES),
    start: point,
    end: point,
    rects: z
      .array(point.extend({ width: z.number().positive(), height: z.number().positive() }))
      .min(1)
      .max(MAX_SELECTION_RECTS),
    documentTime: z.number().positive(),
    movingEdge: z.enum(['start', 'end'])
  }),
  z.strictObject({ kind: z.enum(['miss', 'stale', 'tooLarge']) })
])
export type TextSelectionReply = z.infer<typeof textSelectionReply>
export type TextSelectionHit = Extract<TextSelectionReply, { kind: 'hit' }>
