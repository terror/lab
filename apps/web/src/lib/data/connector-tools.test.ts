import type { ToolChoice } from '@lab/protocol/connectors';
import { expect, test } from 'vitest';

import {
  describeAccess,
  describeChoices,
  differentFirst,
  searchTools,
} from './connector-tools';

function tool(name: string, choice: ToolChoice = 'ask', readOnly = false) {
  return { choice, description: 'foo', name, readOnly };
}

test('tools are found by what they do, names first', () => {
  const tools = [
    { ...tool('bar-delete'), description: 'Removes a bar and its services.' },
    tool('remove-service'),
    tool('create_service'),
  ];

  const search = (query: string) =>
    searchTools({ name: 'Baz', tools }, query).map(({ name }) => name);

  expect([
    search('can Baz delete a service?'),
    search('new services'),
    search('qux'),
  ]).toEqual([['remove-service', 'bar-delete'], ['create_service'], []]);
});

test('a group of tools lists the different ones first and counts each choice', () => {
  const tools = [tool('foo'), tool('bar'), tool('baz', 'off')];

  expect([
    differentFirst(tools).map(({ name }) => name),
    describeChoices(tools),
    describeChoices([tool('foo')]),
  ]).toEqual([['baz', 'foo', 'bar'], '2 ask first, 1 off', '1 tool']);
});

function access(change: ToolChoice, ...read: ToolChoice[]) {
  return describeAccess({
    name: 'foo',
    tools: [
      tool('bar', change),
      ...read.map((choice) => tool('baz', choice, true)),
    ],
  });
}

test('a connector says what Lab may do with it', () => {
  expect([
    describeAccess({ name: 'foo', tools: [] }),
    access('allow', 'ask'),
    access('off', 'off'),
    access('ask', 'ask'),
    access('ask', 'allow', 'ask'),
    access('off', 'allow'),
    access('ask', 'allow'),
  ]).toEqual([
    'This connector has no tools.',
    'Lab uses 1 tool that may make changes without asking. Something Lab reads could trick it into making one.',
    'All of these tools are off.',
    'Lab asks before using any of these tools.',
    'Lab uses 1 read-only tool without asking, and asks before the rest.',
    'Lab can only read from foo, and does it without asking.',
    'Lab asks before using tools that may make changes.',
  ]);
});
