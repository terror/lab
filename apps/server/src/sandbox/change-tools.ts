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
} from '@lab/harness';
import type { ToolDetails } from '@lab/protocol/details';

import { changing, previewed } from './approval';
import {
  MAX_READ_BYTES,
  missing,
  readComputerFile,
  unreadable,
  writeFile,
} from './files';
import { at, computer, path } from './parameters';

const WRITE_LENGTH = 1_000_000;

type Edit = { all?: boolean; new: string; old: string };

async function editedFile(
  where: ReturnType<typeof at>,
  target: string,
  edits: Edit[]
) {
  const file = await readComputerFile(where, target);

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

function signed(value: string, sign: string) {
  return value
    ? value
        .split('\n')
        .map((line) => `${sign} ${line}`)
        .join('\n')
    : '';
}

function editSummary(edits: readonly Edit[]) {
  return edits
    .map((edit) =>
      [signed(edit.old, '-'), signed(edit.new, '+')].filter(Boolean).join('\n')
    )
    .join('\n\n');
}

export const sandboxEdit = labTool({
  name: 'sandbox_edit',
  description:
    "Change part of a text file on the user's computer with small edits, each replacing text that appears exactly once unless it sets all. If any edit doesn't match, nothing is written.",
  callers: ['model', 'tools'],
  executionMode: 'sequential',
  replay: 'safe',
  parameters: obj({
    computer,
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
  execute: (args, api, context) => {
    const draft = () => editedFile(at(api, args), args.path, args.edits);

    return changing<ToolDetails<'sandbox_edit'>>(
      api,
      context,
      args,
      ({ name }) => ({
        action: `Edit ${args.path} on ${name}`,
        summary: [previewed(editSummary(args.edits))],
      }),
      async () => {
        const edited = await draft();

        if (edited.error !== undefined) {
          return failure(edited.error);
        }

        const written = await writeFile(
          at(api, args),
          args.path,
          edited.content
        );

        return {
          details: written,
          output: text(`Edited ${written.path}, now ${written.size} bytes.`),
        };
      },
      async () => (await draft()).error
    );
  },
});

export const sandboxWrite = labTool({
  name: 'sandbox_write',
  description:
    "Write a text file on the user's computer, creating folders as needed and replacing any existing file. Use sandbox_edit to change part of a file.",
  callers: ['model', 'tools'],
  replay: 'safe',
  parameters: obj({
    computer,
    content: str({
      description: 'The full file contents.',
      maxLength: WRITE_LENGTH,
    }),
    path,
  }),
  execute: (args, api, context) =>
    changing<ToolDetails<'sandbox_write'>>(
      api,
      context,
      args,
      ({ name }) => ({
        action: `Write ${args.path} on ${name}`,
        summary: [previewed(args.content) || 'An empty file.'],
      }),
      async () => {
        const written = await writeFile(at(api, args), args.path, args.content);

        return {
          details: written,
          output: text(`Wrote ${written.size} bytes to ${written.path}.`),
        };
      }
    ),
});
