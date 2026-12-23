import { z } from 'zod';

export const phoneMessageSchema = z.discriminatedUnion('type', [
  z.object({ path: z.string().startsWith('/'), type: z.literal('open') }),
  z.object({ challenge: z.string(), type: z.literal('sign-in') }),
  z.object({ title: z.string(), type: z.literal('title') }),
]);

export type PhoneMessage = z.infer<typeof phoneMessageSchema>;
