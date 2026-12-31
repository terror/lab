import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { userDocs } from '@lab/harness';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, chat, toolOutputs } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { harness } from '../core/harness';

test('preferences are shared by the settings and the agent', async () => {
  const headers = await signIn();

  const initial = await call(headers, 'GET', '/preferences');

  const claims = [
    await call(headers, 'POST', '/preferences/hints', { id: 'foo' }),
    await call(headers, 'POST', '/preferences/hints', { id: 'foo' }),
  ];

  const patched = await call(headers, 'PATCH', '/preferences', {
    developerMode: true,
    flags: { words: true },
    scene: 'foo-bar',
    shortcuts: { search: 'CmdOrCtrl+Shift+KeyJ' },
    theme: 'light',
  });

  const invalid = [
    await call(headers, 'PATCH', '/preferences', { theme: 'foo' }),
    await call(headers, 'PATCH', '/preferences', { font: 'foo;' }),
    await call(headers, 'PATCH', '/preferences', { fontSize: 25 }),
    await call(headers, 'PATCH', '/preferences', { scene: 'Foo' }),
    await call(headers, 'PATCH', '/preferences', {
      shortcuts: { search: 'KeyJ' },
    }),
    await call(headers, 'PATCH', '/preferences', { welcome: 'waiting' }),
  ];

  script(
    toolCall('preferences_update', { font: 'foo;' }),
    toolCall('preferences_update', {
      chat_sort: 'title',
      code_font: 'Foo Mono',
      font: 'serif',
      font_size: 18,
      line_numbers: true,
    }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'baz' });

  expect({
    claims: claims.map(({ body }) => body.fresh),
    final: (await call(headers, 'GET', '/preferences')).body,
    initial: initial.body,
    invalid: invalid.map(({ status }) => status),
    outputs: await toolOutputs(headers, id),
    patched: patched.body,
  }).toEqual({
    claims: [true, false],
    final: {
      preferences: {
        chatSort: 'title',
        codeFont: 'Foo Mono',
        developerMode: true,
        flags: { words: true },
        followUp: 'steer',
        font: 'serif',
        fontSize: 18,
        hints: ['foo'],
        lineNumbers: true,
        scene: 'foo-bar',
        shortcuts: { search: 'CmdOrCtrl+Shift+KeyJ' },
        theme: 'light',
        welcome: 'none',
      },
    },
    initial: {
      preferences: {
        chatSort: 'activity',
        codeFont: 'system',
        developerMode: false,
        flags: {},
        followUp: 'steer',
        font: 'inter',
        fontSize: 16,
        hints: [],
        lineNumbers: false,
        scene: 'auto',
        shortcuts: {},
        theme: 'system',
        welcome: 'none',
      },
    },
    invalid: [400, 400, 400, 400, 400, 400],
    outputs: [
      'Pass a font name without quotes or commas.',
      "Changed chatSort, codeFont, font, fontSize, lineNumbers. The user's settings are now: theme light, font serif, code font Foo Mono, font size 18px, code block line numbers on, chats sorted by title.",
    ],
    patched: {
      preferences: {
        chatSort: 'activity',
        codeFont: 'system',
        developerMode: true,
        flags: { words: true },
        followUp: 'steer',
        font: 'inter',
        fontSize: 16,
        hints: ['foo'],
        lineNumbers: false,
        scene: 'foo-bar',
        shortcuts: { search: 'CmdOrCtrl+Shift+KeyJ' },
        theme: 'light',
        welcome: 'none',
      },
    },
  });
});

test('saved preferences gain new settings and lose removed ones', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'GET', '/auth/get-session');

  await harness().commit(async (tx) => {
    const doc = await tx.doc(userDocs.preferences, body.user.id, null);

    Object.assign(doc, { foo: 'bar', theme: 'dark' });
    delete (doc as Partial<typeof doc>).fontSize;
    delete (doc as Partial<typeof doc>).lineNumbers;
    delete (doc as Partial<typeof doc>).scene;
    delete (doc as Partial<typeof doc>).welcome;
  }, BACKGROUND_CONTEXT);

  expect((await call(headers, 'GET', '/preferences')).body).toEqual({
    preferences: {
      chatSort: 'activity',
      codeFont: 'system',
      developerMode: false,
      flags: {},
      followUp: 'steer',
      font: 'inter',
      fontSize: 16,
      hints: [],
      lineNumbers: false,
      scene: 'auto',
      shortcuts: {},
      theme: 'dark',
      welcome: 'none',
    },
  });
});
