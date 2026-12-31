import { spyOn } from 'bun:test';

export function urlOf(input: string | Request | URL) {
  return new URL(input instanceof Request ? input.url : input);
}

export function stubFetch(
  respond: (url: URL, init?: RequestInit) => Promise<Response> | Response
) {
  return spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | Request | URL, init?: RequestInit) =>
        respond(urlOf(input), init),
      { preconnect: fetch.preconnect }
    )
  );
}
