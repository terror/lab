import { spyOn } from 'bun:test';
import http from 'node:http';

import { startServer } from './serve';

export const pictureSite = 'http://192.0.2.1';

export function withPictures(...names: string[]) {
  return {
    attachments: names.map((name) => ({
      data: btoa(name),
      mimeType: 'image/png',
      name,
      type: 'image',
    })),
    content: 'foo',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
  };
}

export function servePictures(respond: (path: string) => Response) {
  const server = startServer((request) =>
    respond(new URL(request.url).pathname)
  );

  const { request } = http;

  spyOn(http, 'request').mockImplementation(((
    options: http.RequestOptions,
    done: (response: http.IncomingMessage) => void
  ) =>
    request(
      { ...options, host: '127.0.0.1', port: server.port },
      done
    )) as typeof http.request);
}
