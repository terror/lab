import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { appGuide } from '@lab/harness/app-kit';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { chat, toolOutputs } from '../../test/client';
import { script, toolCall } from '../../test/models';

async function problems(content: string, ...updates: string[]) {
  const headers = await signIn();

  script(
    toolCall('artifact_create', { content, id: 'foo', title: 'Foo' }),
    ...updates.map((update) =>
      toolCall('artifact_update', { content: update, id: 'foo' })
    ),
    fauxAssistantMessage('bar')
  );

  const outputs = await toolOutputs(
    headers,
    await chat(headers, { content: 'foo' })
  );

  return outputs.map((output) => output?.split('\n').slice(3) ?? []);
}

test('a new app that breaks or ignores the theme is sent back with what to fix', async () => {
  expect(
    await problems(
      `<style>p{color:#fff;background:#000000;border-color:rgb(1,2,3);font-family:foo}</style><img src="https://example.com/foo.png"><i data-lucide="foo"></i><script type="application/json" id="lab-tweaks">[{}]</script><script>localStorage.foo = 1; alert('bar');</script>`
    )
  ).toEqual([
    [
      '- The lab-tweaks list is not valid, so its controls do not show.',
      '- It loads something from the network, which is blocked. Put it inline.',
      '- It uses browser storage, which fails here. Use lab.store.',
      '- It opens a browser dialog, which is blocked. Use a dialog element.',
      '- These icons do not exist: foo.',
      '- It writes its own colors. Unless it is a game or the user asked for that look, use the theme variables, so it also works in dark mode.',
      '- It sets a font. Leave the font out, unless the user asked for one.',
    ],
  ]);
});

test('character codes and ids are not colors', async () => {
  expect(
    await problems(
      '<style>#add, #bad p {} #dad {}</style><p>&#8217;&#8220;&#8221;</p>'
    )
  ).toEqual([[]]);
});

test('apps can inherit fonts', async () => {
  expect(await problems('<style>p{font-family: inherit}</style>')).toEqual([
    [],
  ]);
});

test('styles can’t load pictures from the network, but scripts can read addresses', async () => {
  expect([
    await problems(
      '<style>p{background:url(https://example.com/foo.png)}</style>'
    ),
    await problems("<script>new URL('https://example.com/foo');</script>"),
  ]).toEqual([
    [
      [
        '- It loads something from the network, which is blocked. Put it inline.',
      ],
    ],
    [[]],
  ]);
});

test('an edit that breaks an app is sent back once', async () => {
  const broken = '<script>let foo = ;</script>';

  expect(await problems('<p>foo</p>', broken, broken)).toEqual([
    [],
    ['- A script does not parse: Unexpected ;.'],
    [],
  ]);
});

test('the example app has nothing to fix', async () => {
  const example = /```html\n([^]*?)\n```/.exec(appGuide)?.[1] ?? '';

  expect(await problems(example)).toEqual([[]]);
});
