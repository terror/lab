import { expect, test } from 'bun:test';
import { signInAdmin } from '../../test/auth';
import { call, entries, idle } from '../../test/client';
import { toConversationId } from '../core/ids';

const upstream = 'http://127.0.0.1:11434';
const MODEL = process.env.EVAL_MODEL ?? '';
const out: unknown[] = [];

const tasks: { name: string; say: string[] }[] = [
  { name: 'hello', say: ['Hi! In one sentence, what can you help me with?'] },
  { name: 'memory', say: ['Please remember that I am allergic to peanuts.'] },
  { name: 'schedule', say: ['Every weekday at 8am, remind me to take my vitamins.', 'Actually make it 9am.'] },
  { name: 'app', say: ['Make me a small tip calculator app.', 'Make the default tip 20%.'] },
  { name: 'lookup', say: ['Which scheduled tasks do I have right now?'] },
  { name: 'recall', say: ['What food am I allergic to?'] },
  { name: 'history', say: ['Find the earlier chat where I asked for a tip calculator and tell me its title.'] },
  { name: 'project', say: ['Create a project called Garden and move this chat into it.'] },
];

tasks.push(
  { name: 'picture', say: ['What does this picture show? Which section of the page is open?'] },
  { name: 'advice', say: ['I have 4 friends coming for dinner on Friday, one is vegetarian, and I have two hours. Suggest a menu and a short timeline.'] },
  { name: 'news', say: ['What is in the news today?'] },
);

const only = process.env.EVAL_ONLY?.split(',');

test('eval', async () => {
  const headers = await signInAdmin();
  const requests: Record<string, unknown>[] = [];

  const proxy = Bun.serve({
    port: 0, hostname: '127.0.0.1', idleTimeout: 0,
    fetch: async (request) => {
      const { pathname } = new URL(request.url);
      const text = request.method === 'POST' ? await request.text() : undefined;
      const started = performance.now();
      const response = await fetch(upstream + pathname, { method: request.method, body: text, signal: request.signal, ...({ timeout: false } as object) });
      if (pathname !== '/v1/chat/completions' || !response.body) return new Response(response.body, response);
      const body = JSON.parse(text ?? '{}');
      const row: Record<string, unknown> = { kind: body.tools ? 'main' : 'helper', chars: text?.length, tools: body.tools?.length, effort: body.reasoning_effort, max: body.max_tokens, status: response.status };
      requests.push(row);
      const [a, b] = response.body.tee();
      void (async () => {
        const decoder = new TextDecoder(); let all = '';
        for await (const chunk of b as unknown as AsyncIterable<Uint8Array>) {
          row.first ??= Math.round(performance.now() - started) / 1000;
          all += decoder.decode(chunk, { stream: true });
        }
        row.total = Math.round(performance.now() - started) / 1000;
        row.usage = /"usage":(\{[^}]*\})/.exec(all)?.[1];
        row.written = Number(/"completion_tokens":(\d+)/.exec(all)?.[1]);
        row.finish = /"finish_reason":"(\w+)"/.exec(all)?.[1];
      })().catch((error) => { row.error = String(error); });
      return new Response(a, { headers: response.headers, status: response.status });
    },
  });

  const connected = await call(headers, 'PUT', '/providers/local', { method: 'api_key', settings: { address: proxy.url.origin } });
  expect(connected.status).toBe(204);

  for (const { name, say } of Array.from({ length: Number(process.env.EVAL_REPEAT ?? 1) }, () => tasks).flat()) {
    if (only && !only.includes(name)) continue;
    requests.length = 0;
    const started = performance.now();
    let id = 0;
    const asks: unknown[] = [];
    for (const [index, content] of say.entries()) {
      if (index === 0) {
        const { body } = await call(headers, 'POST', '/conversations', { content, model: { id: MODEL, provider: 'local' }, ...(process.env.EVAL_THINK && { thinkingLevel: process.env.EVAL_THINK as 'high' }), ...(name === 'picture' && { attachments: [{ type: 'image', name: 'foo.png', mimeType: 'image/png', data: Buffer.from(await Bun.file('/private/tmp/claude-501/s/187237055784/scratchpad/demo-local/../eval/picture.png').arrayBuffer()).toString('base64') }] }) });
        id = body.id;
      } else {
        await call(headers, 'POST', `/conversations/${id}/messages`, { content });
      }
      let going = true;
      void (async () => {
        const answered = new Set<string>();
        while (going) {
          const { body } = await call(headers, 'GET', '/conversations/unread');
          const ask = (body.waiting as { ask: { callId: string; kind: string } | null; id: number }[]).find((item) => item.id === id)?.ask;
          if (ask && !answered.has(ask.callId)) {
            answered.add(ask.callId);
            asks.push(ask);
            await call(headers, 'POST', `/conversations/${id}/answers`, { answer: ask.kind === 'approval' ? 'approved' : 'You decide', callId: ask.callId });
          }
          await Bun.sleep(500);
        }
      })();
      const done = await Promise.race([idle(toConversationId(id)).then(() => true), Bun.sleep(300_000).then(() => false)]);
      going = false;
      if (!done) { await call(headers, 'POST', `/conversations/${id}/stop`); break; }
    }
    const said = (await entries(headers, id)).flatMap(({ kind, model }) => (model ?? []).map((m) => ({ kind, role: m.role, error: m.isError, content: JSON.stringify(m.content)?.slice(0, 4000), details: JSON.stringify(m.details)?.slice(0, 300) })));
    const { body: chat } = await call(headers, 'GET', `/conversations/${id}`);
    out.push({ name, seconds: Math.round((performance.now() - started) / 100) / 10, title: chat.title, asks, requests: structuredClone(requests), said });
    await Bun.write(process.env.EVAL_OUT ?? '/dev/null', JSON.stringify(out, null, 1));
  }
  await proxy.stop(true);
}, 7_200_000);
