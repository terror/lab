import { z } from 'zod';

const KEY = 'lab-first-request';

const KEPT_MS = 15 * 60_000;

const requestSchema = z.object({ text: z.string(), until: z.number() });

type FirstRequest = z.infer<typeof requestSchema>;

const nothing: FirstRequest = { text: '', until: 0 };

export function readFirstRequest() {
  try {
    const kept = requestSchema.parse(
      JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null')
    );

    return Date.now() < kept.until ? kept : nothing;
  } catch {
    return nothing;
  }
}

export function keepFirstRequest(text: string) {
  const request = text ? { text, until: Date.now() + KEPT_MS } : nothing;

  try {
    if (text) {
      window.sessionStorage.setItem(KEY, JSON.stringify(request));
    } else {
      window.sessionStorage.removeItem(KEY);
    }
  } catch {
    return request;
  }

  return request;
}

export function takeFirstRequest() {
  const { text } = readFirstRequest();

  keepFirstRequest('');

  return text.trim();
}
