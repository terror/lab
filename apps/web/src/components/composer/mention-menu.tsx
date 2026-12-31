import { type CaretState, typeInto } from '@/components/composer/caret';
import { OptionMenu, useOptionMenu } from '@/components/composer/option-menu';
import { LabMark } from '@/components/ui/lab-mark';
import { UserAvatar } from '@/components/ui/user-avatar';
import type { Speaker } from '@/lib/chat/speakers';

type Mentionable = { label: string; person?: Speaker };

const LIMIT = 8;

const lab: Mentionable = { label: 'Lab' };

const typing = /(?<![\p{L}\p{N}_@.+-])@([\p{L}\p{N}_-]*)$/u;

function matchMentions(query: string, people: readonly Speaker[]) {
  const all = [
    lab,
    ...people.map((person) => ({ label: person.label ?? person.name, person })),
  ];

  const wanted = query.toLowerCase();

  if (all.some(({ label }) => label.toLowerCase() === wanted)) {
    return [];
  }

  return all
    .filter(({ label, person }) =>
      (person?.name ?? label)
        .toLowerCase()
        .split(/\s+/)
        .some((word) => word.startsWith(wanted))
    )
    .slice(0, LIMIT);
}

export function useMentionMenu(
  draft: string,
  caret: CaretState,
  people: readonly Speaker[] | undefined
) {
  const typed = caret && people ? draft.slice(0, caret.at) : '';

  const query = typing.exec(typed)?.[1];

  const options =
    people && query !== undefined ? matchMentions(query, people) : [];

  const at = query === undefined ? undefined : typed.length - query.length - 1;

  return useOptionMenu<Mentionable>({
    at,
    draft,
    groups: options.length > 0 ? [{ label: 'People', options }] : [],
    keyOf: ({ person }) => person?.id ?? 'lab',
    onRun: ({ label }) => {
      if (caret && at !== undefined) {
        typeInto(
          caret.field,
          `@${label} `,
          at,
          draft[caret.at] === ' ' ? caret.at + 1 : caret.at
        );
      }
    },
    query: query ?? '',
  });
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
      {({ label, person }) => (
        <>
          {person ? (
            <UserAvatar
              className='size-5'
              tone={person.tone?.wash}
              user={person}
            />
          ) : (
            <LabMark className='size-5' />
          )}
          <span className='shrink-0 font-medium'>{label}</span>
          <span className='truncate text-muted-foreground'>
            {person ? 'Gets a notification' : 'Answers in this chat'}
          </span>
        </>
      )}
    </OptionMenu>
  );
}
