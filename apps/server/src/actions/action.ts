import type { ConversationId } from '@earendil-works/pi-durable';
import type { ShownArg, ToolDetails, ToolName } from '@lab/protocol/details';
import type { z } from 'zod';

import type { Bucket } from '../core/rate';

export type ActionName = Exclude<ToolName, 'codemode'>;

export type Effect = 'change' | 'read' | 'remove' | 'replace';

export type By = { chatId?: ConversationId; key: string; ownerId: string };

export type Action<
  Name extends ActionName,
  Input extends z.ZodObject,
  Details extends ToolDetails<Name> = ToolDetails<Name>,
> = {
  effect: Effect;
  input: Input;
  limit?: Bucket;
  name: Name;
  run: (by: By, input: z.output<Input>) => Promise<Details>;
  say: (details: ToolDetails<Name>, by: By) => Promise<string> | string;
};

export function action<
  const Name extends ActionName,
  Input extends z.ZodObject<Record<ShownArg<Name>, z.ZodType>>,
  Details extends ToolDetails<Name>,
>(definition: Action<Name, Input, Details>) {
  return definition;
}

export function byPerson(ownerId: string): By {
  return { key: crypto.randomUUID(), ownerId };
}
