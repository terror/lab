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
  listing,
  once,
  requestApproval,
  text,
  int,
  obj,
  opt,
  page,
  str,
  waitingTool,
  whenApproved,
  templates,
  descriptions,
} from '@lab/harness';
import {
  PROJECT_INSTRUCTIONS_LENGTH,
  PROJECT_NAME_LENGTH,
} from '@lab/protocol/lengths';
import { eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { requireOwner } from '../core/records';
import { readLibrary } from '../library/service';
import { approve } from '../transcript/outside';
import { moveToTrash } from '../trash/service';
import { addFile, listFiles, ownedFiles, readFile, removeFile } from './files';
import {
  type Project,
  createProject,
  findProject,
  listProjects,
  moveChat,
  projectOf,
  updateProject,
} from './service';

async function trash(conversationId: ConversationId, id: number) {
  const ownerId = await requireOwner(conversationId);

  const project = await findProject(ownerId, id);

  const chats =
    project &&
    (await moveToTrash('project', ownerId, id, { running: conversationId }));

  return chats && { chats: chats.length, project };
}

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

function line({ id, name: projectName }: Project) {
  return `[${id}] ${projectName}`;
}

const name = str({
  description: 'The project name.',
  maxLength: PROJECT_NAME_LENGTH,
  minLength: 1,
});

const projectId = int({ description: 'The project id.', minimum: 1 });

const missing = 'No project has that id.';

function updated(changed: Project | undefined) {
  return changed
    ? {
        details: { project: changed },
        output: text(`Updated the project ${line(changed)}.`),
      }
    : failure(missing);
}

const projectList = readTool({
  name: 'project_list',
  description: descriptions.projectList,
  parameters: obj({}),
  execute: async (_args, api) => {
    const projects = await listProjects(await requireOwner(api.conversationId));

    return {
      details: { count: projects.length, projects },
      output: listing(projects, {
        empty: 'The user has no projects.',
        line,
      }),
    };
  },
});

const projectCreate = waitingTool({
  name: 'project_create',
  trims: ['name'],
  description: descriptions.projectCreate,
  parameters: obj({ name }),
  execute: async (args, api, context) =>
    whenApproved(
      approve(api, context, {
        action: 'Create a project',
        summary: [args.name],
      }),
      'The user declined to create this project.',
      async () => {
        const created =
          (await api.memo<Project>('project', context)) ??
          (await createProject(
            await requireOwner(api.conversationId),
            args.name
          ));

        if (!created) {
          return failure('The user has too many projects to create another.');
        }

        await api.memo('project', created, context);

        return {
          details: { project: created },
          output: text(`Created the new project ${line(created)}.`),
        };
      }
    ),
});

const projectUpdate = waitingTool({
  name: 'project_update',
  trims: ['name'],
  description: descriptions.projectUpdate,
  parameters: obj({
    id: projectId,
    instructions: opt(
      str({
        description:
          'The full new instructions. Pass an empty string to clear them.',
        maxLength: PROJECT_INSTRUCTIONS_LENGTH,
      })
    ),
    name: opt(name),
  }),
  execute: async ({ id, ...change }, api, context) => {
    if (change.instructions === undefined && change.name === undefined) {
      return failure('Pass a name or instructions to change.');
    }

    const ownerId = await requireOwner(api.conversationId);

    const current = await findProject(ownerId, id);

    if (!current) {
      return failure(missing);
    }

    if (change.instructions === undefined) {
      return whenApproved(
        approve(api, context, {
          action: `Rename the “${current.name}” project`,
          summary: [`Name: ${change.name}`],
        }),
        'The user declined to rename this project.',
        async () => updated(await updateProject(ownerId, id, change))
      );
    }

    return whenApproved(
      requestApproval(api, context, {
        action: `Change the instructions of the “${current.name}” project`,
        summary: [
          change.instructions || 'No instructions.',
          change.name === undefined ? '' : `Name: ${change.name}`,
        ].filter(Boolean),
      }),
      'The user declined to change the project’s instructions.',
      async () => updated(await updateProject(ownerId, id, change))
    );
  },
});

const projectDelete = labTool({
  name: 'project_delete',
  description: descriptions.projectDelete,
  callers: ['model', 'tools'],
  parameters: obj({ id: projectId }),
  execute: async (args, api) => {
    const trashed = await trash(api.conversationId, args.id);

    return trashed
      ? {
          details: trashed,
          output: text(`Moved project ${args.id} and its chats to the Trash.`),
        }
      : failure(missing);
  },
});

const chatMove = labTool({
  name: 'chat_move',
  description: descriptions.chatMove,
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

const READ_LENGTH = 100_000;

const projectFileRead = readTool({
  name: 'project_file_read',
  description: descriptions.projectFileRead({ length: READ_LENGTH }),
  parameters: obj({
    id: int({ minimum: 1 }),
    length: opt(int({ maximum: READ_LENGTH, minimum: 1 })),
    offset: opt(int({ minimum: 0 })),
  }),
  execute: async ({ id, length, offset }, api) => {
    const file = await readFile(api.conversationId, id);

    if (!file) {
      return failure(`No file in this project has the id ${id}.`);
    }

    const shown = page(file.text, offset ?? 0, length ?? READ_LENGTH, {
      ending: 'file',
      next: (end) => `Call project_file_read with offset ${end} to continue.`,
    });

    return {
      details: {
        end: shown.end,
        id,
        name: file.name,
        passage: shown.passage,
        start: shown.start,
        total: shown.total,
      },
      output: text(`${file.name}\n\n${shown.text}`),
    };
  },
});

const FILE_LENGTH = 100_000;

const FILE_NAME_LENGTH = 200;

const SUMMARY_LENGTH = 500;

type FileSource = { library_id?: number; name?: string; text?: string };

const projectFileList = readTool({
  name: 'project_file_list',
  description: descriptions.projectFileList,
  parameters: obj({ project_id: projectId }),
  execute: async ({ project_id }, api) => {
    const files = await ownedFiles(
      await requireOwner(api.conversationId),
      project_id
    );

    if (!files) {
      return failure(missing);
    }

    return {
      details: {
        count: files.length,
        files: files.map(({ id, name: file }) => ({ id, name: file })),
      },
      output: listing(files, {
        empty: 'The project has no files.',
        line: ({ id, name: file, size }) => `[${id}] ${file} (${size} bytes)`,
      }),
    };
  },
});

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
  description: descriptions.projectFileAdd,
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
      return failure(missing);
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
            ? `${file.text.slice(0, SUMMARY_LENGTH)}…`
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
            return failure(missing);
          }

          const { id, name: saved } = added;

          return {
            details: { file: { id, name: saved }, project: target },
            output: text(`Added [${id}] ${saved} to "${target.name}".`),
          };
        } catch (error) {
          if (error instanceof HTTPException) {
            return failure(error.message);
          }

          throw error;
        }
      }
    );
  },
});

const projectFileDelete = waitingTool({
  name: 'project_file_delete',
  description: descriptions.projectFileDelete,
  parameters: obj({
    id: int({ description: 'The file id.', minimum: 1 }),
    project_id: projectId,
  }),
  execute: async ({ id, project_id }, api, context) => {
    const ownerId = await requireOwner(api.conversationId);

    const target = await findProject(ownerId, project_id);

    if (!target) {
      return failure(missing);
    }

    const file = await once(api, 'file', context, async () => {
      const found = (await listFiles(project_id)).find(
        (entry) => entry.id === id
      );

      return found ? { id, name: found.name } : null;
    });

    if (!file) {
      return failure(`No file in this project has the id ${id}.`);
    }

    return whenApproved(
      requestApproval(api, context, {
        action: `Delete “${file.name}” from the “${target.name}” project`,
        summary: [
          'Chats in the project can’t read it any more. This can’t be undone.',
        ],
      }),
      'The user declined to delete this file.',
      async () => {
        await removeFile(ownerId, project_id, id);

        return {
          details: { file, project: target },
          output: text(`Deleted [${id}] ${file.name} from "${target.name}".`),
        };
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
    chatMove,
    projectCreate,
    projectDelete,
    projectFileAdd,
    projectFileDelete,
    projectFileList,
    projectFileRead,
    projectList,
    projectUpdate,
  ],
});
