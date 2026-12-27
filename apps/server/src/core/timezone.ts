import { type Timezone, userDocs } from '@lab/harness';

import { requireOwner } from './records';

export const userTimezone: Timezone = async (conversationId, read, context) => {
  const profile = await read.snapshot(
    userDocs.profile,
    await requireOwner(conversationId),
    context
  );

  return profile?.timezone ?? 'UTC';
};

export function dayFormat(timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone });
}
