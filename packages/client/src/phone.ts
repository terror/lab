import { z } from 'zod';

const themeSchema = z.enum(['system', 'light', 'dark']);

export type Theme = z.infer<typeof themeSchema>;

export const phoneMessageSchema = z.discriminatedUnion('type', [
  z.object({ path: z.string().startsWith('/'), type: z.literal('open') }),
  z.object({ challenge: z.string(), type: z.literal('sign-in') }),
  z.object({ theme: themeSchema, type: z.literal('theme') }),
  z.object({ title: z.string(), type: z.literal('title') }),
]);

export type PhoneMessage = z.infer<typeof phoneMessageSchema>;
