import {
  type UnreadChats,
  backgroundChatsQueryOptions,
} from '@/lib/data/conversations';
import { useFreshFinish } from '@/lib/feel/fresh-finish';
import { useMoment } from '@/lib/feel/moment';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

function activityOf(chats: UnreadChats | undefined) {
  if (chats?.waiting.length) {
    return 'waiting';
  }

  return chats?.runs.length ? 'running' : 'idle';
}

function show(
  activity: ReturnType<typeof activityOf>,
  { finished = false, moving = false } = {}
) {
  void window.labDesktop
    ?.invoke('show_activity', { activity, finished, moving })
    .catch(() => undefined);
}

export function MenuBar() {
  const { data } = useQuery(backgroundChatsQueryOptions);
  const fresh = useFreshFinish(data?.chats);
  const moving = useMoment('menubar.bubble').on;
  const announced = useRef<string>(undefined);

  const activity = activityOf(data);

  useEffect(() => {
    const finished = fresh !== undefined && fresh !== announced.current;

    announced.current = fresh;

    show(activity, { finished, moving });
  }, [activity, fresh, moving]);

  useEffect(() => () => show('idle'), []);

  return null;
}
