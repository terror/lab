import { connectorServices } from '@lab/protocol/connectors';
import { expect, test } from 'vitest';

import type { Ready } from './capabilities';
import { homeSamples, scheduledSamples, welcomeSamples } from './samples';

function asks(ready: Ready) {
  return [...homeSamples(ready), ...scheduledSamples(ready)].flatMap(
    ({ prompt }) =>
      /^Make an image|, search for|Make a picture/.exec(prompt) ?? []
  );
}

test('samples only ask for what the workspace has set up', () => {
  expect([
    asks({ images: true, web: true }),
    asks({ images: false, web: false }),
  ]).toEqual([['Make an image', ', search for', 'Make a picture'], []]);
});

test('new people start with the first two services they connected', () => {
  const connected = { kind: 'connected' as const, tools: [] };

  const { github, gmail, linear, notion } = connectorServices;

  const titles = welcomeSamples([
    { state: connected, url: linear.url },
    { state: { kind: 'unauthorized' }, url: gmail.url },
    { state: connected, url: notion.url },
    { state: connected, url: github.url },
    { state: connected, url: gmail.url },
  ]).map(({ title }) => title);

  expect([titles, welcomeSamples([]).map(({ title }) => title)]).toEqual([
    [
      'Find it in my notes',
      'What’s waiting on me?',
      'Only wake me for a full moon',
    ],
    [
      'Dinners for the week',
      'A monster that eats chores',
      'Only wake me for a full moon',
    ],
  ]);
});
