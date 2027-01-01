import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { readUserDocs } from '@lab/harness';
import {
  and,
  asc,
  eq,
  exists,
  isNull,
  not,
  notExists,
  or,
  sql,
} from 'drizzle-orm';

import { listConnectors } from '../connectors/service';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { inLastingChat, lasting, purged } from '../core/records';
import { flushAll } from '../pipelines';
import { listTasks } from '../schedules/service';
import { documentItem, unshown } from '../transcript/lineage';

type Owned = {
  [Name in keyof typeof schema]: (typeof schema)[Name] extends
    | { ownerId: unknown }
    | { userId: unknown }
    ? Name
    : never;
}[keyof typeof schema];

type Unexported =
  | 'account'
  | 'conversationDeletion'
  | 'milestone'
  | 'oauthAccessToken'
  | 'oauthClient'
  | 'oauthConsent'
  | 'oauthRefreshToken'
  | 'session'
  | 'toolUse'
  | 'workspaceMember';

const deletion = schema.conversationDeletion;

function kept(columns: Parameters<typeof unshown>[0]) {
  return sql`not (${unshown(columns)})`;
}

function heldBy(chat: 'lasting' | 'temporary') {
  const item = schema.libraryItem;
  const version = schema.documentVersion;

  return exists(
    db
      .select({ id: item.id })
      .from(item)
      .innerJoin(
        schema.conversation,
        eq(schema.conversation.id, item.conversationId)
      )
      .leftJoin(schema.document, documentItem)
      .leftJoin(version, eq(version.documentId, schema.document.id))
      .where(
        and(
          eq(schema.conversation.temporary, chat === 'temporary'),
          or(
            eq(item.uploadId, schema.upload.id),
            eq(version.uploadId, schema.upload.id)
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
      .where(
        and(
          eq(schema.app.ownerId, ownerId),
          isNull(schema.app.deletedAt),
          not(purged(schema.app.conversationId))
        )
      )
      .orderBy(asc(schema.app.updatedAt)),
    appHome: await db
      .select({
        addedAt: schema.appHome.addedAt,
        artifactId: schema.appHome.artifactId,
        conversationId: schema.appHome.conversationId,
        phone: schema.appHome.phone,
        position: schema.appHome.position,
        size: schema.appHome.size,
        wide: schema.appHome.wide,
      })
      .from(schema.appHome)
      .where(
        and(
          eq(schema.appHome.userId, ownerId),
          not(purged(schema.appHome.conversationId))
        )
      )
      .orderBy(asc(schema.appHome.addedAt)),
    appMember: await db
      .select({
        artifactId: schema.appMember.artifactId,
        conversationId: schema.appMember.conversationId,
        joinedAt: schema.appMember.joinedAt,
      })
      .from(schema.appMember)
      .where(
        and(
          eq(schema.appMember.userId, ownerId),
          not(purged(schema.appMember.conversationId))
        )
      )
      .orderBy(asc(schema.appMember.joinedAt)),
    appSource: await db
      .select({
        artifactId: schema.appSource.artifactId,
        conversationId: schema.appSource.conversationId,
        minutes: schema.appSource.minutes,
        name: schema.appSource.name,
        url: schema.appSource.url,
      })
      .from(schema.appSource)
      .where(eq(schema.appSource.ownerId, ownerId)),
    artifactPin: await db
      .select({
        artifactId: schema.artifactPin.artifactId,
        conversationId: schema.artifactPin.conversationId,
        createdAt: schema.artifactPin.createdAt,
        projectId: schema.artifactPin.projectId,
      })
      .from(schema.artifactPin)
      .where(
        and(
          eq(schema.artifactPin.ownerId, ownerId),
          not(purged(schema.artifactPin.conversationId))
        )
      )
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
        title: sql<
          string | null
        >`case when ${deletion.id} is null then ${schema.conversation.title} end`,
      })
      .from(schema.conversation)
      .leftJoin(deletion, eq(deletion.id, schema.conversation.id))
      .where(and(eq(schema.conversation.ownerId, ownerId), lasting))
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
      .where(
        and(
          eq(schema.conversationMember.userId, ownerId),
          not(purged(schema.conversationMember.conversationId))
        )
      )
      .orderBy(asc(schema.conversationMember.joinedAt)),
    document: await db
      .select({
        createdAt: schema.document.createdAt,
        id: schema.document.id,
        name: schema.document.name,
        versions: sql<
          { savedAt: string; uploadId: string; version: number }[]
        >`(
          select json_agg(
            json_build_object(
              'savedAt', to_char(saved.saved_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
              'uploadId', saved.upload_id,
              'version', saved.number
            )
            order by saved.number
          )
          from ${schema.documentVersion} as saved
          where saved.document_id = ${schema.document.id}
        )`,
      })
      .from(schema.document)
      .where(
        and(
          eq(schema.document.ownerId, ownerId),
          notExists(
            db
              .select({ id: schema.libraryItem.id })
              .from(schema.libraryItem)
              .where(
                and(
                  documentItem,
                  not(inLastingChat(schema.libraryItem.conversationId))
                )
              )
          )
        )
      )
      .orderBy(asc(schema.document.createdAt)),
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
        and(
          eq(schema.libraryItem.ownerId, ownerId),
          inLastingChat(schema.libraryItem.conversationId),
          kept(schema.libraryItem)
        )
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
        and(
          eq(schema.messageText.ownerId, ownerId),
          inLastingChat(schema.messageText.conversationId),
          kept(schema.messageText)
        )
      )
      .orderBy(asc(schema.messageText.entryId)),
    project: await db
      .select({
        deletedAt: schema.project.deletedAt,
        id: schema.project.id,
        instructions: schema.project.instructions,
        name: schema.project.name,
      })
      .from(schema.project)
      .where(eq(schema.project.ownerId, ownerId))
      .orderBy(asc(schema.project.createdAt)),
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
      .where(
        and(
          eq(schema.upload.ownerId, ownerId),
          or(not(heldBy('temporary')), heldBy('lasting'))
        )
      )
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
    appHome: home,
    appMember: shared,
    appSource: sources,
    artifactPin: pins,
    artifactState: state,
    connector: connectors,
    conversation: conversations,
    conversationMember: sharedChats,
    document: documents,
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
    artifacts: { apps, home, pins, shared, sources, state },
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
    documents,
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
