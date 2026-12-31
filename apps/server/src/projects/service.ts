import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, asc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { type Transaction, db, lockOwner } from '../core/db';
import { abortChats } from '../core/harness';
import {
  type Place,
  liveChatsOf,
  notTrashed,
  withAsides,
} from '../core/records';
import { report } from '../core/report';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { found } from '../http/found';

const PROJECT_LIMIT = 100;

export const projectLimitMessage = `You can have up to ${PROJECT_LIMIT} projects`;

const table = schema.project;

type Row = typeof table.$inferSelect;

const fields = {
  id: table.id,
  instructions: table.instructions,
  name: table.name,
} satisfies Record<
  Exclude<keyof Row, 'createdAt' | 'deletedAt' | 'ownerId' | 'workspaceId'>,
  unknown
>;

export type Project = Pick<Row, keyof typeof fields>;

type ProjectChange = { instructions?: string; name?: string };

export function oneLine(name: string) {
  return name.replace(/\s+/g, ' ');
}

function live(ownerId: string) {
  return and(eq(table.ownerId, ownerId), isNull(table.deletedAt));
}

export function ownedProject(ownerId: string, id: number) {
  return and(eq(table.id, id), live(ownerId));
}

function selectProjects() {
  return db.select(fields).from(table);
}

export async function listProjects(ownerId: string): Promise<Project[]> {
  return selectProjects()
    .where(live(ownerId))
    .orderBy(asc(sql`lower(${table.name})`), asc(table.id));
}

export async function findProject(
  ownerId: string,
  id: number
): Promise<Project | undefined> {
  const [project] = await selectProjects().where(ownedProject(ownerId, id));

  return project;
}

export async function newChatWorkspace(ownerId: string, projectId?: number) {
  if (projectId === undefined) {
    return LEGACY_PATH_WORKSPACE;
  }

  const [project] = await db
    .select({ workspaceId: table.workspaceId })
    .from(table)
    .where(ownedProject(ownerId, projectId));

  return found(project, 'Project not found').workspaceId;
}

async function hasRoom(tx: Transaction, ownerId: string) {
  const [{ count } = { count: 0 }] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(table)
    .where(live(ownerId));

  return count < PROJECT_LIMIT;
}

export async function createProject(
  { ownerId, workspaceId }: Place,
  name: string
): Promise<Project | undefined> {
  return db.transaction(async (tx) => {
    await lockOwner(tx, ownerId);

    if (!(await hasRoom(tx, ownerId))) {
      return undefined;
    }

    const [row] = await tx
      .insert(table)
      .values({ name: oneLine(name), ownerId, workspaceId })
      .returning(fields);

    return row;
  });
}

export async function updateProject(
  ownerId: string,
  id: number,
  change: ProjectChange
): Promise<Project | undefined> {
  const [row] = await db
    .update(table)
    .set({
      ...change,
      ...(change.name !== undefined && { name: oneLine(change.name) }),
    })
    .where(ownedProject(ownerId, id))
    .returning(fields);

  return row;
}

export async function moveChat(
  ownerId: string,
  chatId: ConversationId,
  projectId: number | null
) {
  return db.transaction(async (tx) => {
    await lockOwner(tx, ownerId);

    if (projectId !== null) {
      const [project] = await tx
        .select({ id: table.id })
        .from(table)
        .where(ownedProject(ownerId, projectId))
        .for('update');

      if (!project) {
        return false;
      }
    }

    const rows = await tx
      .update(schema.conversation)
      .set({ projectId })
      .where(and(withAsides(chatId), liveChatsOf(ownerId)))
      .returning({ id: schema.conversation.id });

    return rows.some(({ id }) => id === chatId);
  });
}

export async function projectOf(
  conversationId: ConversationId
): Promise<Project | undefined> {
  const [row] = await db
    .select(fields)
    .from(schema.conversation)
    .innerJoin(table, eq(table.id, schema.conversation.projectId))
    .where(
      and(eq(schema.conversation.id, conversationId), isNull(table.deletedAt))
    );

  return row;
}

export async function trashProject(
  ownerId: string,
  id: number,
  { running }: { running?: ConversationId } = {}
) {
  const trashed = await db.transaction(async (tx) => {
    await lockOwner(tx, ownerId);

    const deletedAt = new Date();

    const [project] = await tx
      .update(table)
      .set({ deletedAt })
      .where(ownedProject(ownerId, id))
      .returning({ id: table.id });

    if (!project) {
      return undefined;
    }

    const chats = await tx
      .update(schema.conversation)
      .set({ deletedAt })
      .where(and(eq(schema.conversation.projectId, id), notTrashed))
      .returning({ id: schema.conversation.id });

    return chats.map((chat) => chat.id);
  });

  await abortChats(trashed ?? [], { except: running }).catch(report);

  return trashed;
}

export async function restoreProject(ownerId: string, id: number) {
  return db.transaction(async (tx) => {
    await lockOwner(tx, ownerId);

    const [row] = await tx
      .select({ deletedAt: table.deletedAt })
      .from(table)
      .where(
        and(
          eq(table.id, id),
          eq(table.ownerId, ownerId),
          isNotNull(table.deletedAt)
        )
      )
      .for('update');

    if (!row?.deletedAt) {
      return false;
    }

    if (!(await hasRoom(tx, ownerId))) {
      throw new HTTPException(400, { message: projectLimitMessage });
    }

    await tx.update(table).set({ deletedAt: null }).where(eq(table.id, id));

    await tx
      .update(schema.conversation)
      .set({ deletedAt: null })
      .where(
        and(
          eq(schema.conversation.projectId, id),
          eq(schema.conversation.deletedAt, row.deletedAt)
        )
      );

    return true;
  });
}
