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
  requestApproval,
  text,
  int,
  obj,
  opt,
  page,
  str,
  waitingTool,
} from '@lab/harness';
import { and, eq, isNull } from 'drizzle-orm';

import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { requireOwner } from '../core/records';
import { PROJECT_INSTRUCTIONS_LENGTH, PROJECT_NAME_LENGTH } from '../lengths';
import { moveToTrash } from '../trash/service';
import { listFiles, readFile } from './files';
import {
  type Project,
  createProject,
  listProjects,
  moveChat,
  projectOf,
  updateProject,
} from './service';

async function trash(conversationId: ConversationId, id: number) {
  const ownerId = await requireOwner(conversationId);

  const project = (await listProjects(ownerId)).find(
    (candidate) => candidate.id === id
  );

  const chats = await db
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.projectId, id),
        isNull(schema.conversation.deletedAt)
      )
    );

  const trashed =
    project &&
    (await moveToTrash('project', ownerId, id, { running: conversationId }));

  return trashed ? { chats: chats.length, project } : undefined;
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
    (await listProjects(ownerId)).find(({ id }) => id === projectId) ?? null;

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
  description:
    "List the user's projects. Projects group related chats in the sidebar.",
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

const projectCreate = labTool({
  name: 'project_create',
  trims: ['name'],
  description:
    'Create a new project. Use chat_move afterwards to put chats in it.',
  callers: ['model', 'tools'],
  parameters: obj({ name }),
  execute: async (args, api, context) => {
    const created =
      (await api.memo<Project>('project', context)) ??
      (await createProject(await requireOwner(api.conversationId), args.name));

    if (!created) {
      return failure('The user has too many projects to create another.');
    }

    await api.memo('project', created, context);

    return {
      details: { project: created },
      output: text(`Created the new project ${line(created)}.`),
    };
  },
});

const projectUpdate = waitingTool({
  name: 'project_update',
  trims: ['name'],
  description:
    'Rename a project or replace its instructions, which apply to every chat in it. Only the fields you pass change. The user approves new instructions first.',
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

    if (change.instructions === undefined) {
      return updated(await updateProject(ownerId, id, change));
    }

    const current = (await listProjects(ownerId)).find(
      (candidate) => candidate.id === id
    );

    if (!current) {
      return failure(missing);
    }

    const { approval, approved } = await requestApproval(api, context, {
      action: `Change the instructions of the “${current.name}” project`,
      summary: [
        change.instructions || 'No instructions.',
        change.name === undefined ? '' : `Name: ${change.name}`,
      ].filter(Boolean),
    });

    if (!approved) {
      return {
        details: { approval },
        output: text('The user declined to change the project’s instructions.'),
      };
    }

    const changed = await updateProject(ownerId, id, change);

    return {
      ...updated(changed),
      details: { approval, ...(changed && { project: changed }) },
    };
  },
});

const projectDelete = labTool({
  name: 'project_delete',
  description:
    'Move a project and every chat in it to the Trash. The user can restore them from Settings → Trash.',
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
  description:
    'Move a chat into a project, or out of its project when project_id is omitted. Moves this chat unless chat_id is given.',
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
  description: `Read a file from this chat's project by id. Text is returned ${READ_LENGTH} characters at a time; pass offset to read further into long files.`,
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

export const project = defineExtension({
  name: 'lab.project',
  sections: [
    section('project', async ({ conversationId }) => {
      const current = await projectOf(conversationId);

      const tools =
        'You can list, create, rename, change the instructions of, and delete projects and move chats between them with project_list, project_create, project_update, project_delete, and chat_move.';

      if (!current) {
        return `This chat is not in a project. ${tools}`;
      }

      const instructions = current.instructions.trim();

      const files = await listFiles(current.id);

      return [
        `This chat is in the user's project ${line(current)}. ${tools}`,
        instructions &&
          `The project's instructions apply to every chat in it and take precedence over the user's general custom instructions:\n${instructions}`,
        files.length > 0 &&
          `The user added these files for every chat in the project. Read one with project_file_read when it could help:\n${files.map((file) => `[${file.id}] ${file.name} (${file.size} bytes)`).join('\n')}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    }),
  ],
  tools: [
    chatMove,
    projectCreate,
    projectDelete,
    projectFileRead,
    projectList,
    projectUpdate,
  ],
});
