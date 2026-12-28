import type { ConversationId } from '@earendil-works/pi-durable';

type Trashed = { deletedAt: Date; id: number; title: string | null };

export type Trashable = {
  list: (ownerId: string) => Promise<Trashed[]>;
  purge: (ownerId: string, id: number) => Promise<ConversationId[] | undefined>;
  restore: (ownerId: string, id: number) => Promise<boolean>;
  trash: (ownerId: string, id: number) => Promise<ConversationId[] | undefined>;
};
