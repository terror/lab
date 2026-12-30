import { posix } from 'node:path';

import { type Where, computerFor } from './chat-computer';
import { run } from './commands';
import type { SearchOptions } from './mac';
import { quoted } from './provider';

const LIST_LIMIT = 500;

const SEARCH_LIMIT = 200;

const BAD_PATTERN = 2;

function shellPath(path: string) {
  return quoted(
    path.startsWith('/') ? posix.normalize(path) : `./${posix.normalize(path)}`
  );
}

function searchCommand({ glob, path, pattern }: Omit<SearchOptions, 'limit'>) {
  const target = shellPath(path);

  const skipped = ['.git', 'node_modules'];

  if (pattern === undefined) {
    const pruned = skipped.map((name) => `-name ${name}`).join(' -o ');

    return `[ -r ${target} ] && find -H ${target} \\( ${pruned} \\) -prune -o -type f -name ${quoted(glob ?? '*')} -print 2>/dev/null | sort`;
  }

  const flags = [
    ...skipped.map((name) => `--exclude-dir=${name}`),
    ...(glob === undefined ? [] : [`--include=${quoted(glob)}`]),
  ];

  const valid = `{ grep -qP -e ${quoted(pattern)} /dev/null 2>/dev/null; [ $? -eq 1 ] || exit ${BAD_PATTERN}; }`;

  return `[ -r ${target} ] && ${valid} && grep -HrnIP ${flags.join(' ')} -e ${quoted(pattern)} -- ${target} 2>/dev/null | cut -c1-500`;
}

export async function searchFiles(
  where: Where,
  options: Omit<SearchOptions, 'limit'>
) {
  const computer = await computerFor(where);

  if (computer.mac) {
    return computer.mac.search({ ...options, limit: SEARCH_LIMIT });
  }

  const { exitCode, output } = await run(
    computer,
    `${searchCommand(options)} | head -${SEARCH_LIMIT + 1}`,
    { signal: where.change?.signal }
  );

  if (exitCode === BAD_PATTERN) {
    throw new Error(
      `Unable to search for ${options.pattern}. Check that it is a valid regular expression.`
    );
  }

  if (exitCode !== 0) {
    throw new Error(`Unable to search ${options.path}.`);
  }

  const lines = output
    .split('\n')
    .filter(Boolean)
    .map((line) => line.replace(/^(\.\/)+/, ''));

  return {
    lines: lines.slice(0, SEARCH_LIMIT),
    more: lines.length > SEARCH_LIMIT,
  };
}

function shownList(lines: readonly string[], more: boolean) {
  const listed = lines.join('\n');

  return more
    ? `${listed}\n\n[Only the first ${LIST_LIMIT} are listed. Pass the path of a folder to list what is in it.]`
    : listed;
}

export async function listFiles(where: Where, path: string) {
  const computer = await computerFor(where);

  if (computer.mac) {
    const { lines, more } = await computer.mac.list(path, LIST_LIMIT);

    return shownList(lines, more);
  }

  const target = shellPath(path);

  const { exitCode, output } = await run(
    computer,
    `[ -r ${target} ] && find -H ${target} -mindepth 1 -maxdepth 2 -name '.*' -prune -o -printf '%y %s %P\\n' 2>/dev/null | sort -k3 | head -${LIST_LIMIT + 1}`,
    { signal: where.change?.signal }
  );

  if (exitCode !== 0) {
    throw new Error(`Unable to list ${path}.`);
  }

  const lines = output.split('\n').filter(Boolean);

  const listed = lines.slice(0, LIST_LIMIT).map((line) => {
    const [type, size, ...name] = line.split(' ');

    return type === 'd'
      ? `${name.join(' ')}/`
      : `${name.join(' ')} (${size} bytes)`;
  });

  return shownList(listed, lines.length > LIST_LIMIT);
}
