import { OptionMenu, useOptionMenu } from '@/components/composer/option-menu';
import {
  type CommandContext,
  type SlashCommand,
  matchCommands,
} from '@/lib/chat/commands';

export function useCommandMenu(
  draft: string,
  context: CommandContext,
  onRun: (command: SlashCommand) => void
) {
  return useOptionMenu({
    keyOf: ({ name }) => name,
    onRun,
    options: matchCommands(draft, context),
    typed: draft,
  });
}

export function CommandMenu({
  menu,
}: {
  menu: ReturnType<typeof useCommandMenu>;
}) {
  return (
    <OptionMenu label='Commands' menu={menu} verb='to run'>
      {(command) => (
        <>
          <command.icon
            aria-hidden='true'
            className='size-4 shrink-0 text-muted-foreground'
          />
          <span className='font-medium'>/{command.name}</span>
          <span className='truncate text-muted-foreground'>
            {command.description}
          </span>
        </>
      )}
    </OptionMenu>
  );
}
