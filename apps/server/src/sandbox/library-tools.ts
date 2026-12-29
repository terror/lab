import {
  int,
  obj,
  opt,
  str,
  labTool,
  once,
  text,
  descriptions,
} from '@lab/harness';
import type { ToolDetails } from '@lab/protocol/details';

import { changing, looking } from './changing';
import { saveFile, uploadFile } from './library';
import { path } from './parameters';

export const sandboxUpload = labTool({
  name: 'sandbox_upload',
  description: descriptions.sandboxUpload,
  callers: ['model', 'tools'],
  replay: 'safe',
  parameters: obj({
    libraryId: int({ description: 'The library file id.', minimum: 1 }),
    path: opt(path),
  }),
  execute: (args, api, context) =>
    changing<ToolDetails<'sandbox_upload'>>(api, context, async (where) => {
      const written = await uploadFile(where, args.libraryId, args.path);

      return {
        details: written,
        output: text(
          `Copied library file ${args.libraryId} to ${written.path}.`
        ),
      };
    }),
});

export const sandboxSave = labTool({
  name: 'sandbox_save',
  description: descriptions.sandboxSave,
  callers: ['model'],
  parameters: obj({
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
    looking(api, async (where) => {
      const saved = await once(api, 'saved', context, () =>
        saveFile(where, args.path, args.name)
      );

      return {
        details: saved,
        output: text(
          `Saved ${saved.name} (${saved.size} bytes) to the library.`
        ),
      };
    }),
});
