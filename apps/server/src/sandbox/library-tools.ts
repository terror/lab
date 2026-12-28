import { int, obj, opt, str, caught, labTool, once, text } from '@lab/harness';
import type { ToolDetails } from '@lab/protocol/details';

import { changing } from './approval';
import { saveFile, uploadFile } from './library';
import { at, computer, path } from './parameters';

export const sandboxUpload = labTool({
  name: 'sandbox_upload',
  description:
    "Copy a file from the user's library onto the computer. Find library ids with library_search.",
  callers: ['model', 'tools'],
  replay: 'safe',
  parameters: obj({
    computer,
    libraryId: int({ description: 'The library file id.', minimum: 1 }),
    path: opt(path),
  }),
  execute: (args, api, context) =>
    changing<ToolDetails<'sandbox_upload'>>(
      api,
      context,
      args,
      ({ name }) => ({
        action: `Copy a library file to ${name}`,
        summary: args.path === undefined ? [] : [args.path],
      }),
      async () => {
        const written = await uploadFile(
          at(api, args),
          args.libraryId,
          args.path
        );

        return {
          details: written,
          output: text(
            `Copied library file ${args.libraryId} to ${written.path}.`
          ),
        };
      }
    ),
});

export const sandboxSave = labTool({
  name: 'sandbox_save',
  description:
    "Save a file from the computer to the user's library and show it in the chat. Use it for files the user should get, such as reports, images, or exports.",
  callers: ['model'],
  parameters: obj({
    computer,
    name: opt(
      str({
        description:
          'The file name to show. Defaults to the file name in the path.',
        maxLength: 200,
        minLength: 1,
      })
    ),
    path,
  }),
  execute: (args, api, context) =>
    caught(async () => {
      const saved = await once(api, 'saved', context, () =>
        saveFile(at(api, args), args.path, args.name)
      );

      return {
        details: saved,
        output: text(
          `Saved ${saved.name} (${saved.size} bytes) to the library.`
        ),
      };
    }),
});
