import { expect, test } from 'vitest';

import { say } from './voice';

test('greetings vary between work prompts', () => {
  const greetings = Array.from({ length: 40 }, (_, index) =>
    say('greeting', undefined, `foo${index}`)
  );

  expect(new Set(greetings)).toEqual(
    new Set([
      'What are we working on?',
      'What would you like to make?',
      'What should we tackle next?',
      'What would you like to explore?',
      'Where should we start?',
      'What can I help with?',
    ])
  );
});
