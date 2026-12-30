import type { MacRequest } from '@lab/protocol/mac';
import { onTestFinished } from 'bun:test';

import app from '../src/app';
import { call, raw } from './client';

export const mac = {
  ask: false,
  folder: '/foo',
  id: '00000000-0000-4000-8000-000000000000',
  name: 'Bar',
};

export async function share(
  headers: Headers,
  change: Partial<typeof mac> = {}
) {
  return call(headers, 'PATCH', '/computer', { mac: { ...mac, ...change } });
}

function answer(headers: Headers, id: string, reply: object | string) {
  return typeof reply === 'string'
    ? app.request(`/api/computer/mac/requests/${id}/file`, {
        body: reply,
        headers,
        method: 'PUT',
      })
    : raw(headers, `/computer/mac/requests/${id}`, 'POST', reply);
}

export async function connect(
  headers: Headers,
  replies: (
    request: MacRequest
  ) => AsyncIterable<object | string> | (object | string)[]
) {
  const response = await raw(
    headers,
    `/computer/mac/requests?device=${mac.id}&prompts=true`
  );

  const reader = response.body?.getReader();

  if (!reader) {
    throw new Error('No stream');
  }

  const seen: object[] = [];

  const ready = Promise.withResolvers<void>();

  const follow = async () => {
    const decoder = new TextDecoder();

    let pending = '';

    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        return;
      }

      pending += decoder.decode(value, { stream: true });

      const events = pending.split('\n\n');

      pending = events.pop() ?? '';

      for (const event of events) {
        ready.resolve();

        const data = /^data: (.+)$/m.exec(event)?.[1];

        if (data) {
          const request = JSON.parse(data) as MacRequest;

          const { id, ...work } = request;

          seen.push(work);

          for await (const reply of replies(request)) {
            await answer(headers, id, reply);
          }
        }
      }
    }
  };

  void follow();

  const disconnect = () => reader.cancel();

  onTestFinished(disconnect);

  await ready.promise;

  return { disconnect, seen };
}
