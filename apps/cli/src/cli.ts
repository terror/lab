import { parseArgs } from 'node:util';

import { chats } from './chats';
import type { Command, Commands } from './command';
import { columns } from './format';
import { instance } from './instance';
import type { Lab } from './lab';
import { models } from './models';
import { people } from './people';
import { schedules } from './schedules';

const groups: Record<string, Commands> = {
  Chats: chats,
  Schedules: schedules,
  People: people,
  Models: models,
  Lab: instance,
};

const commands = Object.values(groups).flatMap((group) =>
  Object.entries(group).map(([usage, command]) => ({
    ...command,
    ...parts(usage),
    usage,
  }))
);

function isName(word: string) {
  return word === word.toLowerCase();
}

function parts(usage: string) {
  const words = usage.split(' ');

  return {
    expected: words.filter((word) => !isName(word)),
    name: words.filter(isName),
  };
}

function signature(usage: string, { flags = {} }: Pick<Command, 'flags'>) {
  return [
    usage,
    ...Object.entries(flags).map(([flag, value]) =>
      value === true ? `[--${flag}]` : `[--${flag} ${value}]`
    ),
  ].join(' ');
}

function help() {
  const rows = Object.entries(groups).map(([title, group]) => ({
    lines: Object.entries(group).map(([usage, command]) => [
      `  ${signature(usage, command)}`,
      command.summary,
    ]),
    title,
  }));

  const lines = columns(rows.flatMap(({ lines: own }) => own)).split('\n');

  return rows
    .map(({ lines: own, title }) =>
      [title, ...lines.splice(0, own.length)].join('\n')
    )
    .join('\n\n');
}

function find(argv: readonly string[]) {
  const [found] = commands
    .filter(({ name }) => name.every((word, index) => argv[index] === word))
    .toSorted((a, b) => b.name.length - a.name.length);

  if (!found) {
    throw new Error(
      `There is no command ${argv[0]}. Run \`./lab help\` to see them all.`
    );
  }

  return found;
}

function accepts(expected: readonly string[], count: number) {
  const required = expected.filter((word) => !word.startsWith('[')).length;

  const rest = expected.some((word) => word.endsWith('...'));

  return count >= required && (rest || count <= expected.length);
}

function parse(
  { expected, flags = {}, name }: ReturnType<typeof find>,
  argv: readonly string[]
) {
  try {
    const { positionals, values } = parseArgs({
      allowPositionals: true,
      args: argv.slice(name.length),
      options: Object.fromEntries(
        Object.entries(flags).map(([flag, value]) => [
          flag,
          { type: value === true ? ('boolean' as const) : ('string' as const) },
        ])
      ),
    });

    return accepts(expected, positionals.length)
      ? { args: positionals, flags: values }
      : undefined;
  } catch {
    return undefined;
  }
}

export async function* run(argv: readonly string[], lab: Lab) {
  if (argv.length === 0 || ['--help', '-h', 'help'].includes(argv[0] ?? '')) {
    yield help();

    return;
  }

  const command = find(argv);

  if (['--help', '-h'].includes(argv.at(-1) ?? '')) {
    yield `${command.summary}\n\nUsage: ./lab ${signature(command.usage, command)}`;

    return;
  }

  const input = parse(command, argv);

  if (!input) {
    throw new Error(`Usage: ./lab ${signature(command.usage, command)}`);
  }

  const output = command.run({ ...input, lab });

  if (output instanceof Promise) {
    yield await output;
  } else {
    yield* output;
  }
}
