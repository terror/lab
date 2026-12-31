import { useMoment } from '@/lib/feel/moment';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { createAtom, useSelector } from '@tanstack/react-store';
import type { InferResponseType } from 'hono/client';
import {
  AppWindow,
  CalendarClock,
  GitBranch,
  ImageIcon,
  ListChecks,
  type LucideIcon,
  Search,
  UsersRound,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import { call, client } from './client';
import { writeDraft } from './drafts';
import { useHint, useLedger } from './hints';
import { useShortcutKeys } from './shortcuts';

const STARTERS = 4;

const TIPS = 3;

type Capabilities = InferResponseType<typeof client.capabilities.$get, 200>;

export type Ready = Capabilities['ready'];

type Tried = Capabilities['tried'];

export type CapabilityId = keyof Tried | 'palette';

type Capability = {
  icon: LucideIcon;
  id: CapabilityId;
  label: string;
  prompt?: string;
  tip?: string;
};

const catalog: { [Id in CapabilityId]: Capability & { id: Id } } = {
  apps: {
    icon: AppWindow,
    id: 'apps',
    label: 'Make an app that remembers',
    prompt: 'Make me a tiny app that remembers …',
    tip: 'Ask for a tiny app that remembers things',
  },
  schedules: {
    icon: CalendarClock,
    id: 'schedules',
    label: 'Run something every morning',
    prompt: 'Every weekday at 8am, …',
    tip: 'Ask Lab to do something every morning',
  },
  images: {
    icon: ImageIcon,
    id: 'images',
    label: 'Draw something',
    prompt: 'Make an image of …',
    tip: 'Ask Lab to draw something',
  },
  helpers: {
    icon: UsersRound,
    id: 'helpers',
    label: 'Compare options side by side',
    prompt: 'Compare three options for … and have a subagent research each',
    tip: 'Ask Lab to send subagents after a big question',
  },
  plan: {
    icon: ListChecks,
    id: 'plan',
    label: 'Plan something with a checklist',
    prompt: 'Plan out … as a checklist and tick it off as you go',
    tip: 'Ask for a plan and Lab ticks it off as it goes',
  },
  branches: { icon: GitBranch, id: 'branches', label: 'Try another answer' },
  palette: {
    icon: Search,
    id: 'palette',
    label: 'Search everything',
  },
};

export const capabilitiesQueryOptions = queryOptions({
  queryKey: ['capabilities'],
  staleTime: 60_000,
  queryFn: ({ signal }) =>
    call(client.capabilities.$get(undefined, { init: { signal } })),
});

export function useSampleSupport(enabled: boolean) {
  return useQuery({ ...capabilitiesQueryOptions, enabled });
}

export function useStarters(enabled = true) {
  const { data } = useSampleSupport(enabled);

  if (!enabled || !data) {
    return [];
  }

  return Object.values(catalog)
    .flatMap(({ icon, id, label, prompt }: Capability) =>
      prompt === undefined || (id === 'images' && !data.ready.images)
        ? []
        : [{ icon, label, prompt }]
    )
    .slice(0, STARTERS);
}

export function useCapabilities(enabled = true) {
  const { data } = useQuery({ ...capabilitiesQueryOptions, enabled });
  const { loaded, seen } = useLedger();
  const searchKeys = useShortcutKeys().search.join('');

  if (!data?.tried || !loaded) {
    return undefined;
  }

  const tried = { ...data.tried, palette: seen.includes('palette') };

  return Object.values(catalog).map((capability) => ({
    ...capability,
    tip:
      capability.id === 'palette'
        ? `Press ${searchKeys} to search chats, files, and settings`
        : capability.tip,
    tried: tried[capability.id],
  }));
}

export function useTip(enabled: boolean, idle: boolean) {
  const offered = useMoment('discovery.tip').on;
  const { seen } = useLedger();
  const [picked, setPicked] = useState<Capability>();

  const tips = seen.filter((id) => id.startsWith('tip:')).length;

  const capabilities = useCapabilities(enabled && offered && tips < TIPS);

  const next =
    tips < TIPS
      ? capabilities?.find(
          ({ id, tip, tried }) =>
            tip !== undefined && !tried && !seen.includes(`tip:${id}`)
        )
      : undefined;

  if (idle && next && picked === undefined) {
    setPicked(next);
  }

  const { retire, show } = useHint(
    `tip:${picked?.id}`,
    enabled && idle && picked !== undefined
  );

  const tip = show ? picked?.tip : undefined;

  useEffect(() => {
    if (tip === undefined) {
      return undefined;
    }

    return retire;
  }, [retire, tip]);

  return tip;
}

const blank = createAtom(false);

export function focusNewChat() {
  blank.set(true);
}

export function tryPrompt(prompt: string) {
  writeDraft('new', prompt);
  focusNewChat();
}

export function useBlank(select: () => void) {
  const pending = useSelector(blank);

  useEffect(() => {
    if (pending) {
      blank.set(false);
      select();
    }
  }, [pending, select]);
}
