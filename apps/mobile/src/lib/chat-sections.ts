import type { ListedActivity } from '@lab/protocol/activity';

export type ListedChat = {
  activity: ListedActivity;
  id: number;
  // Missing when it isn’t known, or someone else’s to change.
  pinned?: boolean;
  title: string | null;
};

export type ListItem =
  | { chat: ListedChat; key: string; kind: 'chat' }
  | { key: string; kind: 'heading'; title: string };

type SharedChat = Omit<ListedChat, 'pinned'> & { owned: boolean };

export function chatItem(chat: ListedChat): ListItem {
  return { chat, key: String(chat.id), kind: 'chat' };
}

export function chatSections({
  all,
  pinned,
  shared,
}: {
  all: readonly ListedChat[];
  pinned: readonly ListedChat[];
  shared: readonly SharedChat[];
}) {
  const above = [
    { chats: pinned, title: 'Pinned' },
    {
      chats: shared.map(({ owned, ...chat }) => ({
        ...chat,
        pinned: owned ? false : undefined,
      })),
      title: 'Shared',
    },
  ].filter(({ chats }) => chats.length > 0);

  const listed = new Set(
    above.flatMap(({ chats }) => chats.map(({ id }) => id))
  );

  const recents = all.filter(({ id }) => !listed.has(id));

  if (above.length === 0) {
    return recents.map(chatItem);
  }

  return [...above, { chats: recents, title: 'Recents' }]
    .filter(({ chats }) => chats.length > 0)
    .flatMap(({ chats, title }): ListItem[] => [
      { key: title, kind: 'heading', title },
      ...chats.map(chatItem),
    ]);
}

export function anyBusy(chats: readonly { activity: ListedActivity }[] = []) {
  return chats.some(
    ({ activity }) => activity === 'running' || activity === 'waiting'
  );
}
