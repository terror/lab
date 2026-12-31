import { schema } from '@lab/db';
import { eq } from 'drizzle-orm';

import { db } from '../core/db';
import { report } from '../core/report';
import { pruneUploads } from '../files/storage';

export async function rename(userId: string, name: string) {
  await db.update(schema.user).set({ name }).where(eq(schema.user.id, userId));
}

export async function setPicture(userId: string, image: string | null) {
  await db.update(schema.user).set({ image }).where(eq(schema.user.id, userId));

  void pruneUploads(userId).catch(report);
}
