import { spyOn } from 'bun:test';
import http from 'node:http';

import { startServer } from './serve';

export const pictureSite = 'http://192.0.2.1';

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
