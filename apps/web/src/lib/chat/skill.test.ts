import { expect, test } from 'vitest';

import { splitSkill, withSkill } from './skill';

test('a skill goes ahead of the message and comes back out of it', () => {
  const content = [
    withSkill('foo', 'bar'),
    withSkill('foo', ''),
    withSkill(undefined, 'bar'),
  ];

  expect({ content, split: content.map(splitSkill) }).toEqual({
    content: ['Use the “foo” skill.\n\nbar', 'Use the “foo” skill.', 'bar'],
    split: [
      { skill: 'foo', text: 'bar' },
      { skill: 'foo', text: '' },
      { skill: undefined, text: 'bar' },
    ],
  });
});
