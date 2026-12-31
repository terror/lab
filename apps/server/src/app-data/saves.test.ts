import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { artifactChat, call, raw, settle } from '../../test/client';

test('an app’s saves reach everyone who has it open and only change the value they saw', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  await settle(id);

  const response = await raw(headers, `/conversations/${id}/app-events`);

  const reader = response.body
    ?.pipeThrough(new TextDecoderStream())
    .getReader();

  const state = `/conversations/${id}/artifacts/bar/state?key=foo`;

  const heard = [(await reader?.read())?.value];

  const replies = [];

  for (const [base, value] of [
    [null, '1'],
    [null, '2'],
    ['1', '2'],
  ]) {
    replies.push(await call(headers, 'PATCH', state, { base, value }));
  }

  await call(headers, 'DELETE', state);

  for (let index = 0; index < 3; index++) {
    heard.push((await reader?.read())?.value);
  }

  await reader?.cancel();

  const saved = 'event: saved\ndata: {"artifactId":"bar","key":"foo"}\n\n';

  expect({
    heard,
    other: (await raw(await signIn(), `/conversations/${id}/app-events`))
      .status,
    replies: replies.map(({ body }) => body),
  }).toEqual({
    heard: ['event: ready\ndata: \n\n', saved, saved, saved],
    other: 404,
    replies: [
      { saved: true, value: '1' },
      { saved: false, value: '1' },
      { saved: true, value: '2' },
    ],
  });
});
