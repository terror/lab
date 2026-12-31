import { type CaretState, typeInto } from '@/components/composer/caret';
import type { Command } from '@/components/composer/commands';
import { OptionMenu, useOptionMenu } from '@/components/composer/option-menu';
import { matchGroups, typedSlash } from '@/components/composer/typed-menu';
import { useStarters } from '@/lib/data/capabilities';
import { skillsQueryOptions } from '@/lib/data/skills';
import { useQuery } from '@tanstack/react-query';
import { type LucideIcon, WandSparkles } from 'lucide-react';

type SlashOption = {
  detail?: string;
  icon: LucideIcon;
  id: string;
  name: string;
  run: () => void;
  words?: readonly string[];
};

const nothing: SlashOption[] = [];

export function useSlashMenu({
  caret,
  commands,
  draft,
  focused,
  onCommand,
  onIdea,
  onSkill,
}: {
  caret: CaretState;
  commands: readonly Command[];
  draft: string;
  focused: boolean;
  onCommand: (command: Command) => void;
  onIdea: ((prompt: string) => void) | undefined;
  onSkill: ((name: string) => void) | undefined;
}) {
  const typed = caret && typedSlash(draft, caret.at);

  const saved = useQuery({
    ...skillsQueryOptions,
    enabled: onSkill !== undefined && focused,
  });

  const starters = useStarters(onIdea !== undefined && typed?.alone === true);

  const skills =
    typed && onSkill && saved.data
      ? saved.data.skills.map(({ description, id, name }) => ({
          detail: description,
          icon: WandSparkles,
          id: `skill:${id}`,
          name,
          run: () => onSkill(name),
        }))
      : nothing;

  const actions = commands.map((command) => ({
    ...command,
    run: () => onCommand(command),
  }));

  const ideas = onIdea
    ? starters.map(({ icon, label, prompt }) => ({
        icon,
        id: `idea:${label}`,
        name: label,
        run: () => onIdea(prompt),
      }))
    : nothing;

  const all = [
    { label: 'Skills', options: skills },
    { label: 'Actions', options: typed?.alone ? actions : nothing },
    { label: 'Try', options: typed?.alone ? ideas : nothing },
  ];

  const query = typed?.query ?? '';

  const { groups, sure } = matchGroups<SlashOption>(all, query);

  const missed =
    !saved.isLoading &&
    !/\s/.test(query) &&
    all.some(({ options }) => options.length > 0);

  return useOptionMenu<SlashOption>({
    at: typed?.at,
    draft,
    groups,
    keyOf: ({ id }) => id,
    note: missed
      ? `No skill or action called “${query}”. Enter sends it as you typed it.`
      : undefined,
    onRun: ({ run }) => {
      if (caret && typed) {
        typeInto(caret.field, '', typed.at, caret.at);
      }

      run();
    },
    query,
    sure,
  });
}

export function SlashMenu({
  caret,
  menu,
}: {
  caret: CaretState;
  menu: ReturnType<typeof useSlashMenu>;
}) {
  return (
    <OptionMenu label='Skills and actions' menu={menu} room={caret?.room}>
      {({ detail, icon: Icon, name }) => (
        <>
          <Icon
            aria-hidden='true'
            className='size-4 shrink-0 text-muted-foreground'
          />
          <span className='max-w-full shrink-0 truncate font-medium'>
            {name}
          </span>
          <span className='truncate text-muted-foreground'>{detail}</span>
        </>
      )}
    </OptionMenu>
  );
}
