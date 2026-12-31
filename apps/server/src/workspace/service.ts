import { schema } from '@lab/db';
import { and, asc, eq, inArray } from 'drizzle-orm';

import type { User } from '../account/auth';
import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { openChat } from '../core/records';
import { roleIn, seated } from '../core/standing';
import { ownedProject } from '../projects/service';

const { conversation, project, scheduledTask, workspaceMember } = schema;

const holding = {
  chat: (userId: string, id: number) =>
    db
      .select({ id: conversation.workspaceId })
      .from(conversation)
      .where(openChat(userId, toConversationId(id))),
  project: (userId: string, id: number) =>
    db
      .select({ id: project.workspaceId })
      .from(project)
      .where(ownedProject(userId, id)),
  task: (userId: string, id: number) =>
    db
      .select({ id: scheduledTask.workspaceId })
      .from(scheduledTask)
      .where(and(eq(scheduledTask.id, id), eq(scheduledTask.ownerId, userId))),
};

export async function listWorkspaces(user: User) {
  const rows = await db
    .select({ member: workspaceMember, name: schema.workspace.name })
    .from(workspaceMember)
    .innerJoin(
      schema.workspace,
      eq(schema.workspace.id, workspaceMember.workspaceId)
    )
    .where(eq(workspaceMember.userId, user.id))
    .orderBy(asc(workspaceMember.workspaceId));

  return rows
    .filter(({ member }) => seated(user, member) === 'active')
    .map(({ member, name }) => ({
      id: member.workspaceId,
      name,
      role: roleIn(user, member),
    }));
}

export async function findWorkspace(
  user: User,
  kind: keyof typeof holding,
  id: number
) {
  const [member] = await db
    .select()
    .from(workspaceMember)
    .where(
      and(
        eq(workspaceMember.userId, user.id),
        inArray(workspaceMember.workspaceId, holding[kind](user.id, id))
      )
    );

  return seated(user, member) === 'active' ? member?.workspaceId : undefined;
}
