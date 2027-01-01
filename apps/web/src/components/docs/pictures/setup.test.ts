import { expect, test } from 'vitest';

import { docs } from '../pages';
import { guideFor, questions, roomsFor } from './setup';

const { os, run, where, who } = questions;

const everyone = os.options.flatMap((a) =>
  run.options.flatMap((b) =>
    where.options.flatMap((c) =>
      who.options.map((d) => ({
        os: a.value,
        run: b.value,
        where: c.value,
        who: d.value,
      }))
    )
  )
);

function titles(answers: Parameters<typeof guideFor>[0]) {
  return Array.from(
    guideFor(answers).matchAll(/^## (.+)$/gm),
    ([, title]) => title
  );
}

test('every command in the steps is one the pages explain', () => {
  const pages = docs.sections
    .flatMap((section) => section.pages.map(({ source }) => source))
    .join('\n');

  const commands = new Set(
    everyone
      .flatMap((answers) =>
        Array.from(
          guideFor(answers).matchAll(/^```sh\n(.+)\n```$/gm),
          ([, command = '']) => command
        )
      )
      .flatMap((command) =>
        command
          .replace('./lab ', '')
          .split(/(?<=^OLLAMA_HOST=0\.0\.0\.0) | (?=--host 0\.0\.0\.0$)/)
      )
  );

  expect([...commands].filter((command) => !pages.includes(command))).toEqual(
    []
  );
});

test('the steps and rooms follow the answers', () => {
  const alone = { os: 'mac', run: 'hosted', where: 'here', who: 'me' } as const;

  const shared = {
    os: 'server',
    run: 'ollama',
    where: 'here',
    who: 'home',
  } as const;

  expect([
    [roomsFor(alone), titles(alone)],
    [roomsFor(shared), titles(shared)],
  ]).toEqual([
    [
      ['lab'],
      ['1. Start Docker', '2. Run the installer', '3. Connect a hosted model'],
    ],
    [
      ['lab', 'model', 'devices', 'household'],
      [
        '1. Start Docker',
        '2. Run the installer',
        '3. Give Lab an address',
        '4. Start Ollama',
        '5. Connect your model',
        '6. Invite your household',
      ],
    ],
  ]);
});
