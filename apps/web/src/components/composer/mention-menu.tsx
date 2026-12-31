import { type CaretState, typeInto } from '@/components/composer/caret';
import { OptionMenu, useOptionMenu } from '@/components/composer/option-menu';
import {
  type Thing,
  type ThingKind,
  thingKinds,
  useThings,
} from '@/components/composer/things';
import { matchGroups, typedMention } from '@/components/composer/typed-menu';
import { LabMark } from '@/components/ui/lab-mark';
import { Sigil } from '@/components/ui/sigil';
import { UserAvatar } from '@/components/ui/user-avatar';
import type { Speaker } from '@/lib/chat/speakers';
import type { LibraryItem } from '@/lib/data/library';
import type { Pointer } from '@lab/protocol/schemas';
import { ChevronLeft } from 'lucide-react';
import { type KeyboardEvent, useState } from 'react';

type MentionOption = {
  detail?: string;
  icon?: Thing['icon'];
  id: string;
  name: string;
  person?: Speaker;
  run: () => void;
  words?: readonly string[];
};

const RECENT_FILES = 5;

function recentThings({ apps, chats, files }: Record<ThingKind, Thing[]>) {
  return [...files.slice(0, 2), ...chats.slice(0, 2), ...apps.slice(0, 1)];
}

export function useMentionMenu({
  caret,
  chatId,
  draft,
  known,
  onFile,
  onPointer,
  people,
  shared,
}: {
  caret: CaretState;
  chatId: number | undefined;
  draft: string;
  known: readonly string[];
  onFile: (item: LibraryItem) => void;
  onPointer: (pointer: Pointer) => void;
  people: readonly Speaker[] | undefined;
  shared: boolean;
}) {
  const typed = caret && typedMention(draft, caret.at, known);

  const at = typed?.at;

  const query = typed?.query ?? '';

  const [browsing, setBrowsing] = useState<{ at: number; kind: ThingKind }>();

  if (browsing && browsing.at !== at) {
    setBrowsing(undefined);
  }

  const { pending, things } = useThings({
    chatId,
    enabled: typed !== undefined,
    filesOnly: shared,
    query,
  });

  const insert = (name: string) => {
    if (caret && at !== undefined) {
      typeInto(
        caret.field,
        `@${name} `,
        at,
        draft[caret.at] === ' ' ? caret.at + 1 : caret.at
      );
    }
  };

  const optionFor = ({ target, ...thing }: Thing): MentionOption => ({
    ...thing,
    run: () => {
      insert(thing.name);

      if ('type' in target) {
        onPointer(target);
      } else {
        onFile(target);
      }
    },
  });

  const everyone: MentionOption[] = people
    ? [
        {
          detail: 'Answers in this chat',
          id: 'lab',
          name: 'Lab',
          run: () => insert('Lab'),
        },
        ...people.map((person) => {
          const name = person.label ?? person.name;

          return {
            detail: 'Gets a notification',
            id: person.id,
            name,
            person,
            run: () => insert(name),
            words: person.name.toLowerCase().split(/\s+/),
          };
        }),
      ]
    : [];

  const kinds = thingKinds.filter(({ id }) => things[id].length > 0);

  const opened =
    query === '' ? kinds.find(({ id }) => id === browsing?.kind) : undefined;

  const grouped = () => {
    if (shared) {
      return [
        { label: 'People', options: everyone },
        {
          label: 'Files · everyone here can open them',
          options: (query === ''
            ? things.files.slice(0, RECENT_FILES)
            : things.files
          ).map(optionFor),
        },
      ];
    }

    if (opened) {
      return [
        {
          label: opened.label,
          options: [
            {
              icon: ChevronLeft,
              id: 'back',
              name: 'Back',
              run: () => setBrowsing(undefined),
            },
            ...things[opened.id].map(optionFor),
          ],
        },
      ];
    }

    if (query !== '') {
      return kinds.map(({ id, label }) => ({
        label,
        options: things[id].map(optionFor),
      }));
    }

    return [
      { label: 'Recent', options: recentThings(things).map(optionFor) },
      {
        label: 'Browse',
        options: kinds.map(({ icon, id, label }) => ({
          icon,
          id: `browse:${id}`,
          name: label,
          run: () => at !== undefined && setBrowsing({ at, kind: id }),
        })),
      },
    ];
  };

  const { groups, sure } = matchGroups<MentionOption>(grouped(), query);

  const missed = !pending && query !== '' && !/\s/.test(query);

  const menu = useOptionMenu<MentionOption>({
    at,
    draft,
    first: opened ? 1 : 0,
    groups,
    keyOf: ({ id }) => id,
    note: missed
      ? `Nothing called “${query}”. Enter sends it as you typed it.`
      : undefined,
    onRun: ({ run }) => run(),
    query: `${opened?.id ?? ''}:${query}`,
    sure,
  });

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (opened && menu.open && event.key === 'Backspace') {
      event.preventDefault();
      setBrowsing(undefined);

      return true;
    }

    return menu.onKeyDown(event);
  };

  return { ...menu, onKeyDown };
}

function MentionIcon({
  icon: Icon,
  person,
}: Pick<MentionOption, 'icon' | 'person'>) {
  if (person) {
    return (
      <UserAvatar className='size-5' tone={person.tone?.wash} user={person} />
    );
  }

  if (Icon === undefined) {
    return <LabMark className='size-5' />;
  }

  if (typeof Icon === 'string') {
    return (
      <Sigil
        className='shrink-0 text-muted-foreground'
        kind='app'
        seed={Icon}
      />
    );
  }

  return (
    <Icon
      aria-hidden='true'
      className='size-4 shrink-0 text-muted-foreground'
    />
  );
}

export function MentionMenu({
  caret,
  menu,
}: {
  caret: CaretState;
  menu: ReturnType<typeof useMentionMenu>;
}) {
  return (
    <OptionMenu label='Mention' menu={menu} room={caret?.room}>
      {({ detail, icon, name, person }) => (
        <>
          <MentionIcon icon={icon} person={person} />
          <span className='max-w-full truncate font-medium'>{name}</span>
          <span className='shrink-0 text-muted-foreground'>{detail}</span>
        </>
      )}
    </OptionMenu>
  );
}
