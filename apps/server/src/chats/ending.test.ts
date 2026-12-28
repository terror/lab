import { fauxAssistantMessage, fauxThinking } from '@earendil-works/pi-ai';
import { CONTINUE_PROMPT } from '@lab/protocol/schemas';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, chat, entries, settle } from '../../test/client';
import { script } from '../../test/models';
import { chatFailure } from './ending';

const silent = fauxAssistantMessage([fauxThinking('bar')]);

async function said(headers: Headers, id: Parameters<typeof entries>[1]) {
  return (await entries(headers, id)).flatMap(({ model }) =>
    (model ?? [])
      .filter(({ role }) => role !== 'system')
      .map(({ content }) => content)
  );
}

test('a model that stops without answering is asked to carry on', async () => {
  const headers = await signIn();

  script(silent, fauxAssistantMessage('baz'));

  const id = await chat(headers, { content: 'foo' });

  expect({
    failure: await chatFailure(id),
    said: await said(headers, id),
  }).toEqual({
    failure: null,
    said: [
      'foo',
      [{ thinking: 'bar', type: 'thinking' }],
      CONTINUE_PROMPT,
      [{ text: 'baz', type: 'text' }],
    ],
  });
});

test('a model that stops without answering twice fails and can be retried', async () => {
  const headers = await signIn();

  script(silent, silent);

  const id = await chat(headers, { content: 'foo' });

  const failure = await chatFailure(id);

  script(fauxAssistantMessage('baz'));

  await call(headers, 'POST', `/conversations/${id}/retry`, {});

  await settle(id);

  expect({
    failure,
    retried: await chatFailure(id),
    said: (await said(headers, id)).at(-1),
  }).toEqual({
    failure: 'no_answer',
    retried: null,
    said: [{ text: 'baz', type: 'text' }],
  });
});
