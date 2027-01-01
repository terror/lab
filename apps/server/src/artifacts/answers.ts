import { z } from 'zod';

export const openApp = z.object({
  artifactId: z.string(),
  chat: z.boolean(),
  conversationId: z.number(),
  from: z.string().nullable(),
  guest: z.boolean(),
  title: z.string(),
  updatedAt: z.string(),
});
