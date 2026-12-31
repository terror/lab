import type { ConversationId } from '@earendil-works/pi-durable';
import type { ShownArg, ToolDetails, ToolName } from '@lab/protocol/details';
import type { z } from 'zod';

export type ActionName = Exclude<ToolName, 'codemode'>;

type By = { chatId?: ConversationId; key: string; ownerId: string };

export type Action<Name extends ActionName, Input extends z.ZodObject> = {
  input: Input;
  name: Name;
  run: (by: By, input: z.output<Input>) => Promise<ToolDetails<Name>>;
  say: (details: ToolDetails<Name>) => string;
};

export function action<
  const Name extends ActionName,
  Input extends z.ZodObject<Record<ShownArg<Name>, z.ZodType>>,
>(definition: Action<Name, Input>) {
  return definition;
}

export function byPerson(ownerId: string): By {
  return { key: crypto.randomUUID(), ownerId };
}
