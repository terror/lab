import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import {
  int,
  obj,
  opt,
  failure,
  readTool,
  page,
  text,
  descriptions,
} from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import type { ToolDetails } from '@lab/protocol/details';

import { looking } from './changing';
import { type Where, computerFor } from './chat-computer';
import {
  type UnreadableFile,
  isPdf,
  missing,
  readComputerFile,
  unreadable,
} from './files';
import { path } from './parameters';
import { renderPage } from './pdf-page';
import { preparePicture, readPicture } from './pictures';

const SANDBOX_OUTPUT_LENGTH = 100_000;

async function showPage(
  where: Where,
  { page: number = 1, path: target }: { page?: number; path: string },
  file: UnreadableFile,
  api: ToolExecutionApi,
  context: Context
) {
  const rendered = await renderPage(where, {
    page: number,
    path: target,
    signal: context.abortSignal,
  });

  if ('reason' in rendered) {
    return text(
      `${unreadable(target, file)} Page ${number} could not be shown because ${rendered.reason}.`
    );
  }

  const picture = await preparePicture(
    rendered.content,
    'image/png',
    api,
    context
  );

  if (!picture) {
    return text(
      `${unreadable(target, file)} Page ${number} could not be shown because its picture could not be opened.`
    );
  }

  return [...text(`${target}\n\nPage ${number} of ${rendered.pages}`), picture];
}

async function showPicture(
  target: string,
  file: UnreadableFile,
  api: ToolExecutionApi,
  context: Context
) {
  const found = await readPicture(file.content);

  if (!found) {
    return text(unreadable(target, file));
  }

  if (file.kind === 'large' || found.large) {
    return text(
      `${target} is a picture too large to look at. Make a smaller copy with sandbox_exec and read that.`
    );
  }

  const picture = await preparePicture(file.content, found.type, api, context);

  if (!picture) {
    return text(
      `${unreadable(target, file)} It could not be shown because the picture is damaged.`
    );
  }

  return [...text(`${target} (${found.type}, ${file.size} bytes)`), picture];
}

export const sandboxRead = readTool({
  name: 'sandbox_read',
  description: descriptions.sandboxRead,
  parameters: obj({
    offset: opt(
      int({ description: 'Character offset to continue from.', minimum: 0 })
    ),
    page: opt(
      int({
        description: 'The page of a PDF to look at. Defaults to 1.',
        minimum: 1,
      })
    ),
    path,
  }),
  execute: (args, api, context) =>
    looking<ToolDetails<'sandbox_read'>>(api, context, async (where) => {
      const file = await readComputerFile(await computerFor(where), args.path);

      if (!file) {
        return failure(missing(args.path));
      }

      switch (file.kind) {
        case 'binary':
        case 'large':
          return {
            details: {
              path: args.path,
              ...(file.kind === 'binary' && { size: file.size }),
            },
            output: isPdf(file.content)
              ? await showPage(where, args, file, api, context)
              : await showPicture(args.path, file, api, context),
          };
        case 'text': {
          const shown = page(
            file.text,
            args.offset ?? 0,
            SANDBOX_OUTPUT_LENGTH,
            {
              ending: 'file',
              next: (end) =>
                `Call sandbox_read with offset ${end} to continue.`,
            }
          );

          return {
            details: {
              end: shown.end,
              passage: shown.passage,
              path: args.path,
              start: shown.start,
              total: shown.total,
            },
            output: text(shown.text),
          };
        }
        default:
          return assertNever(file);
      }
    }),
});
