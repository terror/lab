import { expect, test } from 'bun:test';

import {
  asksLab,
  mentioned,
  named,
  splitMentions,
  toggleLab,
} from './mentions';

test('only a message that names Lab itself asks Lab', () => {
  const asks = ['@Lab foo', 'foo, @lab?', 'foo\n@LAB.', '> bar\n\n@Lab foo'];

  const talks = [
    'foo',
    'Lab foo',
    'foo@lab.com',
    '@lab.com',
    '@labels',
    '@lab-foo',
    '> @Lab bar\n\nfoo',
  ];

  expect([asks.filter(asksLab), talks.filter(asksLab)]).toEqual([asks, []]);
});

test('a message splits around each mention of Lab and the people in it', () => {
  expect(
    splitMentions('@Lab foo@lab.com, @lab? @foo bar @foo', ['foo', 'foo bar'])
  ).toEqual([
    { name: 'Lab', text: '@Lab' },
    { name: undefined, text: ' foo@lab.com, ' },
    { name: 'Lab', text: '@lab' },
    { name: undefined, text: '? ' },
    { name: 'foo bar', text: '@foo bar' },
    { name: undefined, text: ' ' },
    { name: 'foo', text: '@foo' },
  ]);
});

test('people are mentioned by first name unless someone else here has it too', () => {
  const people = ['foo bar', 'foo baz', 'José (qux)', ''].map((name) => ({
    name,
  }));

  const names = (text: string) =>
    mentioned(text, people).map(({ name }) => name);

  expect(
    ['@foo bar, @josé', '@foo', '> @foo bar\n\n@foo baz', '@Joséphine @'].map(
      names
    )
  ).toEqual([['foo bar', 'José (qux)'], [], ['foo baz'], []]);
});

test('things are named only by their whole name', () => {
  const things = ['foo', 'foo bar', 'baz'].map((name) => ({ name }));

  expect(named('@Foo bar, @bazz', things)).toEqual([{ name: 'foo bar' }]);
});

test('toggling adds a mention in front, or takes out every one', () => {
  expect(['foo', '@Lab foo, @lab bar'].map(toggleLab)).toEqual([
    '@Lab foo',
    'foo, bar',
  ]);
});
