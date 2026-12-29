import {
  arr,
  bool,
  obj,
  opt,
  str,
  applyEdits,
  failure,
  labTool,
  text,
  descriptions,
} from '@lab/harness';
import type { ToolDetails } from '@lab/protocol/details';

import { changing } from './changing';
import { type Computer, computerFor } from './chat-computer';
import {
  MAX_READ_BYTES,
  changingFile,
  missing,
  readComputerFile,
  unreadable,
  writeFile,
} from './files';
import { path } from './parameters';

const WRITE_LENGTH = 1_000_000;

type Edit = { all?: boolean; new: string; old: string };

async function editedFile(computer: Computer, target: string, edits: Edit[]) {
  const file = await readComputerFile(computer, target);

  if (!file) {
    return { error: missing(target) };
  }

  if (file.kind !== 'text') {
    return { error: unreadable(target, file) };
  }

  const edited = applyEdits(file.text, edits, MAX_READ_BYTES);

  return 'error' in edited
    ? { error: edited.error }
    : { content: `${file.mark}${edited.content}` };
}

export const sandboxEdit = labTool({
  name: 'sandbox_edit',
  description: descriptions.sandboxEdit,
  callers: ['model', 'tools'],
  executionMode: 'sequential',
  replay: 'safe',
  parameters: obj({
    edits: arr(
      obj({
        all: opt(
          bool({ description: 'Replace every place the old text appears.' })
        ),
        new: str({
          description: 'The replacement text.',
          maxLength: WRITE_LENGTH,
        }),
        old: str({
          description:
            'Text that appears exactly once in the file, unless all is true.',
          maxLength: WRITE_LENGTH,
          minLength: 1,
        }),
      }),
      { maxItems: 50, minItems: 1 }
    ),
    path,
  }),
  execute: (args, api, context) =>
    changing<ToolDetails<'sandbox_edit'>>(api, context, async (where) => {
      const computer = await computerFor(where);

      return changingFile(
        computer,
        args.path,
        context.abortSignal,
        async () => {
          const edited = await editedFile(computer, args.path, args.edits);

          if (edited.error !== undefined) {
            return failure(edited.error);
          }

          const written = await writeFile(computer, args.path, edited.content);

          return {
            details: written,
            output: text(`Edited ${written.path}, now ${written.size} bytes.`),
          };
        }
      );
    }),
});

export const sandboxWrite = labTool({
  name: 'sandbox_write',
  description: descriptions.sandboxWrite,
  callers: ['model', 'tools'],
  replay: 'safe',
  parameters: obj({
    content: str({
      description: 'The full file contents.',
      maxLength: WRITE_LENGTH,
    }),
    path,
  }),
  execute: (args, api, context) =>
    changing<ToolDetails<'sandbox_write'>>(api, context, async (where) => {
      const computer = await computerFor(where);

      const written = await changingFile(
        computer,
        args.path,
        context.abortSignal,
        () => writeFile(computer, args.path, args.content)
      );

      return {
        details: written,
        output: text(`Wrote ${written.size} bytes to ${written.path}.`),
      };
    }),
});
