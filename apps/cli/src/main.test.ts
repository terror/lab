import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { signInAdmin } from '../../server/test/auth';
import { chat, send } from '../../server/test/client';
import { script } from '../../server/test/models';

test('a slow reader gets all of a long chat', async () => {
  const answer = 'bar '.repeat(30_000).trim();

  script(fauxAssistantMessage(answer));

  const id = await chat(await signInAdmin(), { content: 'foo' });

  const server = Bun.serve({ fetch: (request) => send(request), port: 0 });

  const reader = Bun.spawn(
    [
      'sh',
      '-c',
      `bun src/main.ts chats read ${id} | (dd bs=1 count=1; sleep 0.5; cat)`,
    ],
    {
      cwd: `${import.meta.dir}/..`,
      env: { ...process.env, PORT: String(server.port) },
      stderr: 'ignore',
    }
  );

  const shown = await new Response(reader.stdout).text();

  await server.stop();

  expect(shown).toBe(
    `You: foo\n\nLab: ${answer}\n\nhttp://localhost:3000/c/${id}\n`
  );
});
