import {
  type UnreadChats,
  backgroundChatsQueryOptions,
} from '@/lib/data/conversations';
import { type DesktopChat, desktop } from '@/lib/desktop/native';
import { alertTag } from '@/lib/feel/alerts';
import { useFreshFinish } from '@/lib/feel/fresh-finish';
import { useMoment } from '@/lib/feel/moment';
import { conversationTitle } from '@lab/protocol/chats';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

function listed(
  chats: readonly Pick<UnreadChats['runs'][number], 'id' | 'title'>[]
): DesktopChat[] {
  return chats.map(({ id, title }) => ({
    tag: alertTag(id),
    title: conversationTitle(title),
  }));
}

const menuBarQueryOptions = queryOptions({
  ...backgroundChatsQueryOptions,
  select: ({ chats, runs, waiting }: UnreadChats) => ({
    chats,
    running: listed(runs),
    waiting: listed(waiting),
  }),
});

function activityOf(
  running: readonly DesktopChat[] | undefined,
  waiting: readonly DesktopChat[] | undefined
) {
  if (waiting?.length) {
    return 'waiting';
  }

  return running?.length ? 'running' : 'idle';
}

function tell(told: Promise<unknown>) {
  void told.catch(() => undefined);
}

export function MenuBar() {
  const { data } = useQuery(menuBarQueryOptions);
  const fresh = useFreshFinish(data?.chats);
  const moving = useMoment('menubar.bubble').on;
  const announced = useRef<string>(undefined);

  const { running, waiting } = data ?? {};

  const activity = activityOf(running, waiting);

  useEffect(() => {
    const finished = fresh !== undefined && fresh !== announced.current;

    announced.current = fresh;

    tell(desktop.showActivity({ activity, finished, moving }));
  }, [activity, fresh, moving]);

  useEffect(() => {
    if (running && waiting) {
      tell(desktop.showChats({ running, waiting }));
    }
  }, [running, waiting]);

  useEffect(
    () => () => {
      tell(
        desktop.showActivity({
          activity: 'idle',
          finished: false,
          moving: false,
        })
      );
      tell(desktop.showChats({ running: [], waiting: [] }));
    },
    []
  );

  return null;
}
