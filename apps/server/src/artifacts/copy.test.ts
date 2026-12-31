import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { call, chat, settle } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { type Person, person, status } from '../../test/people';

const image = {
  attachments: [
    { data: 'Zm9v', mimeType: 'image/png', name: 'foo', type: 'image' },
  ],
  model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
};

async function picture({ headers }: Person): Promise<number> {
  const { body } = await call(headers, 'GET', '/library');

  return body.items[0].id;
}

async function copied({ headers }: Person, app: string) {
  const { body } = await call(headers, 'POST', `${app}/copy`);

  const copy = `/conversations/${body.id}/artifacts/bar`;

  const { content } = (await call(headers, 'GET', copy)).body;

  const ids = Array.from(
    content.matchAll(/lab-image:(\d+)/g),
    ([, id]: RegExpMatchArray) => id
  );

  return () =>
    Promise.all(
      ids.map((id) => status(headers, 'GET', `${copy}/images/${id}`))
    );
}

test('a copy of an app keeps the pictures the app shows', async () => {
  const [owner, member, guest] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  await chat(member.headers, { ...image, content: 'foo' });
  await chat(owner.headers, { ...image, content: 'foo' });

  await settle();

  const [theirs, elsewhere] = [await picture(member), await picture(owner)];

  const id = await chat(owner.headers, { ...image, content: 'foo' });

  await settle();

  const content = [await picture(owner), elsewhere, theirs]
    .map((item) => `lab-image:${item}`)
    .join(' ');

  script(
    toolCall('artifact_create', { content, id: 'bar', title: 'Bar' }),
    fauxAssistantMessage('qux')
  );

  await call(owner.headers, 'POST', `/conversations/${id}/messages`, {
    content: 'foo',
  });

  await settle(id);

  const app = `/conversations/${id}/artifacts/bar`;

  await call(owner.headers, 'PUT', `${app}/people`, { people: [guest.id] });

  const alone = await copied(guest, app);

  await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: [member.id],
  });

  const together = await copied(member, app);

  await call(owner.headers, 'DELETE', `/conversations/${id}`);

  expect({ alone: await alone(), together: await together() }).toEqual({
    alone: [200, 200, 400],
    together: [200, 400, 400],
  });
});
