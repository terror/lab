import {
  obj,
  opt,
  str,
  failure,
  listing,
  readTool,
  text,
  descriptions,
} from '@lab/harness';
import type { ToolDetails } from '@lab/protocol/details';

import { looking } from './changing';
import { listFiles, searchFiles } from './listing';
import { path } from './parameters';

export const sandboxList = readTool({
  name: 'sandbox_list',
  description: descriptions.sandboxList,
  parameters: obj({ path: opt(path) }),
  execute: (args, api, context) =>
    looking(api, context, async (where) => {
      const files = await listFiles(where, args.path ?? '.');

      return {
        details: { path: args.path ?? '.' },
        output: text(files || 'No files.'),
      };
    }),
});

export const sandboxSearch = readTool({
  name: 'sandbox_search',
  description: descriptions.sandboxSearch,
  parameters: obj({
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
  execute: ({ glob, path: target = '.', pattern }, api, context) =>
    looking<ToolDetails<'sandbox_search'>>(api, context, async (where) => {
      if (glob === undefined && pattern === undefined) {
        return failure('Pass a pattern, a glob, or both.');
      }

      const { lines, more } = await searchFiles(where, {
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
