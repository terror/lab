import { schema } from '@lab/db';
import { and, asc, eq, isNull } from 'drizzle-orm';

import { db } from '../core/db';
import { type AppPlace, keepsApps, ofApp } from '../core/records';
import { findProject } from '../projects/service';
import { readArtifact } from '../transcript/artifacts';

const table = schema.artifactPin;

const projects = schema.project;

export async function listPins(ownerId: string) {
  const rows = await db
    .select({
      artifactId: table.artifactId,
      conversationId: table.conversationId,
      projectId: table.projectId,
      seenVersion: table.seenVersion,
    })
    .from(table)
    .innerJoin(
      schema.conversation,
      eq(schema.conversation.id, table.conversationId)
    )
    .leftJoin(projects, eq(projects.id, table.projectId))
    .where(
      and(eq(table.ownerId, ownerId), keepsApps, isNull(projects.deletedAt))
    )
    .orderBy(asc(table.createdAt));

  const pins = await Promise.all(
    rows.map(async (row) => {
      const artifact = await readArtifact(row);

      return artifact
        ? [{ ...row, title: artifact.title, version: artifact.version }]
        : [];
    })
  );

  return pins.flat();
}

export async function pinArtifact(
  ownerId: string,
  place: AppPlace,
  projectId: number | null,
  version: number
) {
  if (projectId !== null && !(await findProject(ownerId, projectId))) {
    return false;
  }

  await db
    .insert(table)
    .values({ ...place, ownerId, projectId, seenVersion: version })
    .onConflictDoUpdate({
      set: { projectId },
      target: [table.conversationId, table.artifactId],
    });

  return true;
}

export async function seeArtifact(place: AppPlace, version: number) {
  await db
    .update(table)
    .set({ seenVersion: version })
    .where(ofApp(table, place));
}

export async function unpinArtifact(place: AppPlace) {
  await db.delete(table).where(ofApp(table, place));
}
