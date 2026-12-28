import type { Speaker } from '@/components/chat/speakers';
import { OptionMenu, useOptionMenu } from '@/components/composer/option-menu';
import { LabMark } from '@/components/shared/lab-mark';
import { UserAvatar } from '@/components/sidebar/account-menu';
import { useState } from 'react';

type Mentionable = { label: string; person?: Speaker };

type Caret = { at: number; field: HTMLTextAreaElement; text: string };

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
  people: readonly Speaker[] | undefined
) {
  const [caret, setCaret] = useState<Caret>();

  const typed = caret?.text === draft ? draft.slice(0, caret.at) : '';

  const query = typing.exec(typed)?.[1];

  const menu = useOptionMenu<Mentionable>({
    keyOf: ({ person }) => person?.id ?? 'lab',
    onRun: ({ label }) => {
      if (!caret || query === undefined) {
        return;
      }

      const { at, field } = caret;

      field.setRangeText(
        `@${label} `,
        at - query.length - 1,
        draft[at] === ' ' ? at + 1 : at,
        'end'
      );

      field.dispatchEvent(new Event('input', { bubbles: true }));
    },
    options: people && query !== undefined ? matchMentions(query, people) : [],
    typed,
  });

  return {
    ...menu,
    onCaret: (field: HTMLTextAreaElement) => {
      if (!people) {
        return;
      }

      const { selectionEnd, selectionStart, value } = field;

      setCaret({
        at: selectionStart === selectionEnd ? selectionStart : 0,
        field,
        text: value,
      });
    },
    onLeave: () => setCaret(undefined),
  };
}

export function MentionMenu({
  menu,
}: {
  menu: ReturnType<typeof useMentionMenu>;
}) {
  return (
    <OptionMenu label='Mention' menu={menu} verb='to mention'>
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
