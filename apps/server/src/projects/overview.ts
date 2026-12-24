import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { userDocs } from '@lab/harness';
import { eq, sql } from 'drizzle-orm';

import { db } from '../core/db';
import { harness } from '../core/harness';
import { listProjects } from './service';

const table = schema.projectFile;

export async function listOverviews(ownerId: string) {
  const [projects, files, memory] = await Promise.all([
    listProjects(ownerId),
    db
      .select({
        count: sql<number>`count(*)::int`,
        projectId: table.projectId,
      })
      .from(table)
      .where(eq(table.ownerId, ownerId))
      .groupBy(table.projectId),
    harness().snapshot(userDocs.memory, ownerId, BACKGROUND_CONTEXT),
  ]);

  const memories = memory?.memories ?? [];

  return projects.map((project) => ({
    ...project,
    files: files.find(({ projectId }) => projectId === project.id)?.count ?? 0,
    memories: memories.filter(({ projectId }) => projectId === project.id)
      .length,
  }));
}
