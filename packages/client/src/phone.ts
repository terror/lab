import type { Preferences } from '@lab/protocol/preferences';
import { z } from 'zod';

export type Theme = Preferences['theme'];

const themeSchema = z.enum({
  dark: 'dark',
  light: 'light',
  system: 'system',
} satisfies { [Name in Theme]: Name });

export const phoneMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('composing') }),
  z.object({ type: z.literal('locate') }),
  z.object({ path: z.string().startsWith('/'), type: z.literal('open') }),
  z.object({ challenge: z.string(), type: z.literal('sign-in') }),
  z.object({ theme: themeSchema, type: z.literal('theme') }),
  z.object({ title: z.string(), type: z.literal('title') }),
]);

export type PhoneMessage = z.infer<typeof phoneMessageSchema>;

export const sharedSchema = z.object({
  files: z.array(
    z.object({ data: z.string(), mimeType: z.string(), name: z.string() })
  ),
  text: z.string(),
});

export type Shared = z.infer<typeof sharedSchema>;
