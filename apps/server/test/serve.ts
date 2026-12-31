import { onTestFinished } from 'bun:test';

export function startServer(
  respond: (request: Request) => Promise<Response> | Response
) {
  const server = Bun.serve({ fetch: respond, hostname: '127.0.0.1', port: 0 });

  onTestFinished(() => server.stop(true));

  return server;
}

export function streamed(chunks: readonly object[]) {
  const events = chunks.map((chunk) => JSON.stringify(chunk));

  return new Response(
    [...events, '[DONE]'].map((event) => `data: ${event}\n\n`).join(''),
    { headers: { 'content-type': 'text/event-stream' } }
  );
}
