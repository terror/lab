import {
  type ConversationId,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  failure,
  labTool,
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
import { FILE_READ_LENGTH } from '@lab/protocol/lengths';
import { cut } from '@lab/protocol/text';
import { eq } from 'drizzle-orm';

import { agentTool } from '../actions/agent-tool';
import { db } from '../core/db';
import { toConversationId } from '../core/ids';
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
  requireFile,
  requireProject,
} from './actions';
import { addFile, listFiles, readFile } from './files';
import { findProject, moveChat, projectOf } from './service';

async function move(
  conversationId: ConversationId,
  chatId: ConversationId,
  projectId: number | null
) {
  const ownerId = await requireOwner(conversationId);

  if (!(await moveChat(ownerId, chatId, projectId))) {
    return undefined;
  }

  const [chat] = await db
    .select({ id: schema.conversation.id, title: schema.conversation.title })
    .from(schema.conversation)
    .where(eq(schema.conversation.id, chatId));

  const project =
    projectId === null
      ? null
      : ((await findProject(ownerId, projectId)) ?? null);

  return chat && { chat, project };
}

const projectId = int({ description: 'The project id.', minimum: 1 });

const creating = agentTool(projectCreate, {
  before: async (_by, { name }) => ({
    approval: {
      request: { action: 'Create a project', summary: [name] },
      when: 'outside',
    },
  }),
  declined: 'The user declined to create this project.',
});

const changing = agentTool(projectUpdate, {
  before: async ({ ownerId }, { id, instructions, name }) => {
    if (instructions === undefined && name === undefined) {
      return {};
    }

    const project = await requireProject(ownerId, id);

    if (instructions === undefined) {
      return {
        approval: {
          request: {
            action: `Rename the “${project.name}” project`,
            summary: [`Name: ${name}`],
          },
          when: 'outside',
        },
      };
    }

    return {
      approval: {
        request: {
          action: `Change the instructions of the “${project.name}” project`,
          summary: [
            instructions || 'No instructions.',
            name === undefined ? '' : `Name: ${name}`,
          ].filter(Boolean),
        },
        when: 'always',
      },
    };
  },
  declined: 'The user declined to change this project.',
});

const deleting = agentTool(projectDelete, {
  before: async ({ ownerId }, { id }) => ({
    done: { project: await requireProject(ownerId, id) },
  }),
});

const chatMove = labTool({
  name: 'chat_move',
  callers: ['model', 'tools'],
  parameters: obj({
    chat_id: opt(
      int({
        description: 'The chat to move. Defaults to this chat.',
        minimum: 1,
      })
    ),
    project_id: opt(projectId),
  }),
  execute: async (args, api) => {
    const chat = toConversationId(args.chat_id ?? api.conversationId);

    const target = args.project_id ?? null;

    const moved = await move(api.conversationId, chat, target);

    if (!moved) {
      return failure('No chat or project has that id.');
    }

    return {
      details: moved,
      output: text(
        target === null
          ? `Moved chat ${chat} out of its project.`
          : `Moved chat ${chat} into project ${target}.`
      ),
    };
  },
});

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

const FILE_NAME_LENGTH = 200;

const SUMMARY_LENGTH = 500;

type FileSource = { library_id?: number; name?: string; text?: string };

async function newFile(
  conversationId: ConversationId,
  { library_id, name: file, text: written }: FileSource
) {
  if (library_id === undefined) {
    return file && written && !written.includes('\0')
      ? { name: file.replaceAll(/\s+/g, ' '), text: written }
      : undefined;
  }

  const item = await readLibrary(conversationId, library_id);

  return item?.kind === 'file' && item.text
    ? { name: file ?? item.name, text: item.text }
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
        maxLength: FILE_NAME_LENGTH,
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

const deletingFile = agentTool(projectFileDelete, {
  before: async ({ ownerId }, { id, project_id }) => {
    const done = await requireFile(ownerId, project_id, id);

    return {
      approval: {
        request: {
          action: `Delete “${done.file.name}” from the “${done.project.name}” project`,
          summary: [
            'Chats in the project can’t read it any more. This can’t be undone.',
          ],
        },
        when: 'always',
      },
      done,
    };
  },
  declined: 'The user declined to delete this file.',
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
    chatMove,
    creating,
    deleting,
    projectFileAdd,
    deletingFile,
    agentTool(projectFileList),
    projectFileRead,
    agentTool(projectList),
    changing,
  ],
});
