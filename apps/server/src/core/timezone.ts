import { type Timezone, userDocs } from '@lab/harness';
import { z } from 'zod';

import { requireOwner } from './records';
import { readUserDoc } from './user-docs';

export const userTimezone: Timezone = async (conversationId, read, context) => {
  const profile = await read.snapshot(
    userDocs.profile,
    await requireOwner(conversationId),
    context
  );

  return profile?.timezone ?? 'UTC';
};

export async function ownerTimezone(ownerId: string) {
  return (await readUserDoc(userDocs.profile, ownerId))?.timezone ?? 'UTC';
}

export function isDate(value: string) {
  return z.iso.date().safeParse(value).success;
}

export function dayFormat(timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone });
}
