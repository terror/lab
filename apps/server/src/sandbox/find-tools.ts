import {
  obj,
  opt,
  str,
  caught,
  failure,
  listing,
  readTool,
  text,
} from '@lab/harness';
import type { ToolDetails } from '@lab/protocol/details';

import { listFiles, searchFiles } from './listing';
import { at, computer, path } from './parameters';

export const sandboxList = readTool({
  name: 'sandbox_list',
  description:
    "List files on the user's computer, two levels deep, with their sizes. Hidden files are left out.",
  parameters: obj({
    computer,
    path: opt(path),
  }),
  execute: (args, api) =>
    caught(async () => {
      const files = await listFiles(at(api, args), args.path ?? '.');

      return {
        details: { path: args.path ?? '.' },
        output: text(files || 'No files.'),
      };
    }),
});

export const sandboxSearch = readTool({
  name: 'sandbox_search',
  description:
    "Search files on the user's computer. Pass a pattern to find matching lines, with their file and line number, a glob to find files by name, or both to search only those files.",
  parameters: obj({
    computer,
    glob: opt(
      str({
        description: 'A file name pattern, like *.ts.',
        maxLength: 200,
        minLength: 1,
      })
    ),
    path: opt(path),
    pattern: opt(
      str({
        description:
          'A regular expression, matched against each line. Start it with (?i) to ignore case.',
        maxLength: 1_000,
        minLength: 1,
      })
    ),
  }),
  execute: ({ computer: place, glob, path: target = '.', pattern }, api) =>
    caught<ToolDetails<'sandbox_search'>>(async () => {
      if (glob === undefined && pattern === undefined) {
        return failure('Pass a pattern, a glob, or both.');
      }

      const { lines, more } = await searchFiles(at(api, { computer: place }), {
        glob,
        path: target,
        pattern,
      });

      return {
        details: { count: lines.length, path: target },
        output: listing(lines, {
          empty: 'No matches.',
          line: (line) => line,
          note: more
            ? 'There are more matches. Search a smaller folder or a narrower pattern.'
            : undefined,
        }),
      };
    }),
});
