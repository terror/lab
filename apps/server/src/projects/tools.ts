import {
  type ConversationId,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';
import {
  failure,
  readTool,
  once,
  text,
  int,
  obj,
  opt,
  page,
  str,
  waitingTool,
  whenApproved,
  templates,
} from '@lab/harness';
import {
  ATTACHMENT_NAME_LENGTH,
  FILE_READ_LENGTH,
} from '@lab/protocol/lengths';
import { cut } from '@lab/protocol/text';

import { chatTool } from '../actions/agent-tool';
import { requireOwner } from '../core/records';
import { refused } from '../http/refused';
import { readLibrary } from '../library/service';
import { approve } from '../transcript/outside';
import {
  MISSING,
  projectCreate,
  projectDelete,
  projectFileDelete,
  projectFileList,
  projectList,
  projectUpdate,
} from './actions';
import { addFile, listFiles, readFile } from './files';
import { findProject, oneLine, projectOf } from './service';

const projectId = int({ description: 'The project id.', minimum: 1 });

const projectFileRead = readTool({
  name: 'project_file_read',
  parameters: obj({
    id: int({ minimum: 1 }),
    length: opt(int({ maximum: FILE_READ_LENGTH, minimum: 1 })),
    offset: opt(int({ minimum: 0 })),
  }),
  execute: async ({ id, length, offset }, api) => {
    const file = await readFile(api.conversationId, id);

    if (!file) {
      return failure(`No file in this project has the id ${id}.`);
    }

    const shown = page(file.text, offset ?? 0, length ?? FILE_READ_LENGTH, {
      ending: 'file',
      next: (end) => `Call project_file_read with offset ${end} to continue.`,
    });

    return {
      details: {
        id,
        name: file.name,
        ...shown.details,
      },
      output: text(`${file.name}\n\n${shown.text}`),
    };
  },
});

const FILE_LENGTH = 100_000;

const SUMMARY_LENGTH = 500;

type FileSource = { library_id?: number; name?: string; text?: string };

async function newFile(
  conversationId: ConversationId,
  { library_id, name: file, text: written }: FileSource
) {
  if (library_id === undefined) {
    return file && written && !written.includes('\0')
      ? { name: oneLine(file), text: written }
      : undefined;
  }

  const item = await readLibrary(conversationId, library_id);

  return item?.kind === 'file' && item.text
    ? { name: oneLine(file ?? item.name), text: item.text }
    : undefined;
}

const projectFileAdd = waitingTool({
  name: 'project_file_add',
  trims: ['name'],
  parameters: obj({
    library_id: opt(
      int({
        description:
          'A text file from library_search to add as it is, instead of text.',
        minimum: 1,
      })
    ),
    name: opt(
      str({
        description: 'The file name, like notes.md. Needed with text.',
        maxLength: ATTACHMENT_NAME_LENGTH,
        minLength: 1,
      })
    ),
    project_id: projectId,
    text: opt(
      str({
        description: 'The whole text of the file.',
        maxLength: FILE_LENGTH,
        minLength: 1,
      })
    ),
  }),
  execute: async ({ project_id, ...source }, api, context) => {
    const ownerId = await requireOwner(api.conversationId);

    const target = await findProject(ownerId, project_id);

    if (!target) {
      return failure(MISSING);
    }

    const file = await newFile(api.conversationId, source);

    if (!file) {
      return failure('Pass a name and text, or the library_id of a text file.');
    }

    return whenApproved(
      approve(api, context, {
        action: `Add “${file.name}” to the “${target.name}” project`,
        summary: [
          file.text.length > SUMMARY_LENGTH
            ? `${cut(file.text, SUMMARY_LENGTH)}…`
            : file.text,
        ],
      }),
      'The user declined to add this file.',
      async () => {
        try {
          const added = await once(
            api,
            'file',
            context,
            async () => (await addFile(ownerId, project_id, file)) ?? null
          );

          if (!added) {
            return failure(MISSING);
          }

          const { id, name: saved } = added;

          return {
            details: { file: { id, name: saved }, project: target },
            output: text(`Added [${id}] ${saved} to "${target.name}".`),
          };
        } catch (error) {
          return refused(error);
        }
      }
    );
  },
});

export const project = defineExtension({
  name: 'lab.project',
  sections: [
    section('project', async ({ conversationId }) => {
      const current = await projectOf(conversationId);

      return templates.project({
        files: current ? await listFiles(current.id) : [],
        instructions: current?.instructions.trim() ?? '',
        project: current ?? null,
      });
    }),
  ],
  tools: [
    chatTool(projectCreate),
    chatTool(projectDelete),
    projectFileAdd,
    chatTool(projectFileDelete),
    chatTool(projectFileList),
    projectFileRead,
    chatTool(projectList),
    chatTool(projectUpdate),
  ],
});
