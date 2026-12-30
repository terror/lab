import type { ConversationId } from '@earendil-works/pi-durable';

type Trashed = { deletedAt: Date; id: number; title: string | null };

export type Purge =
  | { chats: ConversationId[]; status: 'purged' }
  | { status: 'gone' }
  | { status: 'kept' };

export type Trashable = {
  list: (ownerId: string) => Promise<Trashed[]>;
  purge: (ownerId: string, id: number) => Promise<Purge>;
  restore: (ownerId: string, id: number) => Promise<boolean>;
  trash: (ownerId: string, id: number) => Promise<ConversationId[] | undefined>;
};
