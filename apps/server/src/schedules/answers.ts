import { type ScheduledTask, computerPlaces } from '@lab/protocol/details';
import { z } from 'zod';

export const savedTask = z.object({
  agent: z.string().nullable(),
  computer: z.enum(computerPlaces).nullable(),
  conversationId: z.number().nullable(),
  cron: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  id: z.number(),
  lastError: z.string().nullable(),
  lastRunAt: z.string().nullable(),
  nextRunAt: z.string().nullable(),
  prompt: z.string(),
  quiet: z.boolean(),
  timezone: z.string(),
  title: z.string(),
} satisfies Record<keyof ScheduledTask, z.ZodType>);

export type SavedTask = z.infer<typeof savedTask>;
