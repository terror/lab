import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { readUserDocs, retireUserDocs } from '@lab/harness';
import { and, asc, eq, exists, gte, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import { removeConnector } from '../connectors/connections';
import { listConnectors } from '../connectors/service';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { flushAll } from '../pipelines/pipelines';
import { listProjects } from '../projects/service';
import { destroyComputer } from '../sandbox/service';
import { listTasks } from '../schedules/service';

type Owned = {
  [Name in keyof typeof schema]: (typeof schema)[Name] extends
    | { ownerId: unknown }
    | { userId: unknown }
    ? Name
    : never;
}[keyof typeof schema];

type Unexported = 'account' | 'conversationDeletion' | 'session' | 'toolUse';

const deletion = schema.conversationDeletion;

const branch = alias(schema.conversation, 'branch');

function kept({
  conversationId,
  entryId,
}: {
  conversationId: AnyPgColumn;
  entryId: AnyPgColumn;
}) {
  return or(
    notExists(
      db
        .select({ id: deletion.id })
        .from(deletion)
        .where(eq(deletion.id, conversationId))
    ),
    exists(
      db
        .select({ id: branch.id })
        .from(branch)
        .where(
          and(
            eq(branch.parentId, conversationId),
            gte(branch.parentEntryId, entryId)
          )
        )
    )
  );
}

async function ownedRows(ownerId: string) {
  await flushAll();

  return {
    app: await db
      .select({
        artifactId: schema.app.artifactId,
        conversationId: schema.app.conversationId,
        title: schema.app.title,
        updatedAt: schema.app.updatedAt,
      })
      .from(schema.app)
      .where(eq(schema.app.ownerId, ownerId))
      .orderBy(asc(schema.app.updatedAt)),
    artifactPin: await db
      .select({
        artifactId: schema.artifactPin.artifactId,
        conversationId: schema.artifactPin.conversationId,
        createdAt: schema.artifactPin.createdAt,
        projectId: schema.artifactPin.projectId,
      })
      .from(schema.artifactPin)
      .where(eq(schema.artifactPin.ownerId, ownerId))
      .orderBy(asc(schema.artifactPin.createdAt)),
    artifactState: await db
      .select({
        artifactId: schema.artifactState.artifactId,
        conversationId: schema.artifactState.conversationId,
        key: schema.artifactState.key,
        value: schema.artifactState.value,
      })
      .from(schema.artifactState)
      .where(eq(schema.artifactState.ownerId, ownerId)),
    connector: (await listConnectors(ownerId)).connectors,
    conversation: await db
      .select({
        createdAt: schema.conversation.createdAt,
        deletedAt: schema.conversation.deletedAt,
        id: schema.conversation.id,
        projectId: schema.conversation.projectId,
        title: schema.conversation.title,
      })
      .from(schema.conversation)
      .where(eq(schema.conversation.ownerId, ownerId))
      .orderBy(asc(schema.conversation.createdAt)),
    conversationMember: await db
      .select({
        conversationId: schema.conversationMember.conversationId,
        joinedAt: schema.conversationMember.joinedAt,
        title: schema.conversation.title,
      })
      .from(schema.conversationMember)
      .innerJoin(
        schema.conversation,
        eq(schema.conversation.id, schema.conversationMember.conversationId)
      )
      .where(eq(schema.conversationMember.userId, ownerId))
      .orderBy(asc(schema.conversationMember.joinedAt)),
    libraryItem: await db
      .select({
        conversationId: schema.libraryItem.conversationId,
        createdAt: schema.libraryItem.createdAt,
        id: schema.libraryItem.id,
        kind: schema.libraryItem.kind,
        mimeType: schema.libraryItem.mimeType,
        name: schema.libraryItem.name,
        size: schema.libraryItem.size,
      })
      .from(schema.libraryItem)
      .where(
        and(eq(schema.libraryItem.ownerId, ownerId), kept(schema.libraryItem))
      )
      .orderBy(asc(schema.libraryItem.createdAt)),
    messageText: await db
      .select({
        conversationId: schema.messageText.conversationId,
        createdAt: schema.messageText.createdAt,
        role: schema.messageText.role,
        text: schema.messageText.text,
      })
      .from(schema.messageText)
      .where(
        and(eq(schema.messageText.ownerId, ownerId), kept(schema.messageText))
      )
      .orderBy(asc(schema.messageText.entryId)),
    project: await listProjects(ownerId),
    projectFile: await db
      .select({
        content: schema.projectFile.content,
        createdAt: schema.projectFile.createdAt,
        id: schema.projectFile.id,
        name: schema.projectFile.name,
        projectId: schema.projectFile.projectId,
      })
      .from(schema.projectFile)
      .where(eq(schema.projectFile.ownerId, ownerId))
      .orderBy(asc(schema.projectFile.createdAt)),
    scheduledRun: await db
      .select({
        note: schema.scheduledRun.note,
        reason: schema.scheduledRun.reason,
        startedAt: schema.scheduledRun.startedAt,
        status: schema.scheduledRun.status,
        taskId: schema.scheduledRun.taskId,
      })
      .from(schema.scheduledRun)
      .where(eq(schema.scheduledRun.ownerId, ownerId))
      .orderBy(asc(schema.scheduledRun.id)),
    scheduledTask: await listTasks(ownerId),
    spendBudget: await db
      .select({ limit: schema.spendBudget.monthlyLimit })
      .from(schema.spendBudget)
      .where(eq(schema.spendBudget.ownerId, ownerId)),
    upload: await db
      .select({
        createdAt: schema.upload.createdAt,
        id: schema.upload.id,
        mimeType: schema.upload.mimeType,
        size: sql`octet_length(${schema.upload.content})`.mapWith(Number),
      })
      .from(schema.upload)
      .where(eq(schema.upload.ownerId, ownerId))
      .orderBy(asc(schema.upload.createdAt)),
    usageEvent: await db
      .select({
        cacheRead: schema.usageEvent.cacheRead,
        cacheWrite: schema.usageEvent.cacheWrite,
        conversationId: schema.usageEvent.conversationId,
        cost: schema.usageEvent.cost,
        createdAt: schema.usageEvent.createdAt,
        input: schema.usageEvent.input,
        kind: schema.usageEvent.kind,
        model: schema.usageEvent.model,
        output: schema.usageEvent.output,
        provider: schema.usageEvent.provider,
      })
      .from(schema.usageEvent)
      .where(eq(schema.usageEvent.ownerId, ownerId))
      .orderBy(asc(schema.usageEvent.createdAt)),
  } satisfies Record<Exclude<Owned, Unexported>, unknown>;
}

export async function exportAccount(user: {
  createdAt: Date;
  email: string;
  id: string;
  name: string;
}) {
  const {
    app: apps,
    artifactPin: pins,
    artifactState: state,
    connector: connectors,
    conversation: conversations,
    conversationMember: sharedChats,
    libraryItem: library,
    messageText: messages,
    project: projects,
    projectFile: projectFiles,
    scheduledRun: scheduleRuns,
    scheduledTask: schedules,
    spendBudget: [budget],
    upload: uploads,
    usageEvent: events,
    ...rest
  } = await ownedRows(user.id);

  const byChat = Map.groupBy(messages, ({ conversationId }) => conversationId);

  return {
    account: { createdAt: user.createdAt, email: user.email, name: user.name },
    artifacts: { apps, pins, state },
    chats: conversations.map((chat) => ({
      ...chat,
      messages: (byChat.get(chat.id) ?? []).map(
        ({ createdAt, role, text }) => ({ createdAt, role, text })
      ),
    })),
    connectors: connectors.map(({ enabled, name, url }) => ({
      enabled,
      name,
      url,
    })),
    exportedAt: new Date(),
    library,
    projectFiles,
    projects,
    scheduleRuns,
    schedules,
    sharedChats,
    uploads,
    usage: { events, monthlyLimit: budget?.limit ?? null },
    ...rest,
    ...(await readUserDocs(harness(), user.id, BACKGROUND_CONTEXT)),
  };
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function ownedChats(client: Pick<typeof db, 'select'>, ownerId: string) {
  return client
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(eq(schema.conversation.ownerId, ownerId));
}

export async function deleteAccount(
  ownerId: string,
  forget?: (tx: Transaction) => Promise<void>
) {
  const [conversations, connectors] = await Promise.all([
    ownedChats(db, ownerId),
    db
      .select({ id: schema.connector.id })
      .from(schema.connector)
      .where(eq(schema.connector.ownerId, ownerId)),
  ]);

  for (const { id } of conversations) {
    await (
      await harness().conversation(id, BACKGROUND_CONTEXT)
    )?.abort(BACKGROUND_CONTEXT);
  }

  await destroyComputer(ownerId);

  for (const { id } of connectors) {
    await removeConnector(id);
  }

  await harness().commit(
    (tx) => retireUserDocs(tx, ownerId),
    BACKGROUND_CONTEXT
  );

  await db.transaction(async (tx) => {
    await tx
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.id, ownerId))
      .for('update');

    const deleted = await ownedChats(tx, ownerId);

    await tx
      .update(schema.conversationDeletion)
      .set({ ownerId: null })
      .where(eq(schema.conversationDeletion.ownerId, ownerId));

    if (deleted.length > 0) {
      await tx
        .insert(schema.conversationDeletion)
        .values(deleted.map(({ id }) => ({ id, ownerId: null })))
        .onConflictDoNothing();
    }

    await tx.delete(schema.user).where(eq(schema.user.id, ownerId));

    await forget?.(tx);
  });
}
