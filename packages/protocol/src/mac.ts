import { z } from 'zod';

export const macRequestSchema = z.discriminatedUnion('kind', [
  z.object({ id: z.string(), kind: z.literal('cancel') }),
  z.object({
    glob: z.string().optional(),
    id: z.string(),
    kind: z.literal('search'),
    limit: z.number(),
    path: z.string(),
    pattern: z.string().optional(),
  }),
  z.object({
    id: z.string(),
    kind: z.literal('list'),
    limit: z.number(),
    path: z.string(),
  }),
  z.object({
    id: z.string(),
    kind: z.literal('read'),
    limit: z.number(),
    path: z.string(),
  }),
  z.object({
    command: z.string(),
    id: z.string(),
    kind: z.literal('run'),
    timeoutMs: z.number(),
  }),
  z.object({
    content: z.string(),
    id: z.string(),
    kind: z.literal('write'),
    path: z.string(),
  }),
]);

export type MacRequest = z.infer<typeof macRequestSchema>;
