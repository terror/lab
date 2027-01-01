import type { ShownArg, ToolDetails } from '@lab/protocol/details';
import type { ParamKeys } from 'hono/types';
import type { z } from 'zod';

import type { Bucket } from '../core/rate';
import type { Command, ListedCommand } from '../http/command';
import type { Action, ActionName, By } from './action';
import type { InChats } from './agent-tool';

export type Method = 'delete' | 'patch' | 'post';

export type Field<Input extends z.ZodObject> = keyof z.input<Input> & string;

type Fields<Input extends z.ZodObject> = {
  [K in Field<Input>]?: z.ZodType<z.output<Input>[K]>;
};

export type ForAgents<Input extends z.ZodObject> =
  | {
      about?: string;
      asks: string | false;
      fields?: Fields<Input>;
      limit?: Bucket;
      only?: readonly Field<Input>[];
    }
  | { runs: readonly string[]; withheld?: string }
  | { withheld: string };

type Route<
  Input extends z.ZodObject,
  M extends Method,
  Path extends string,
  Hidden extends Field<Input>,
  Returns extends z.ZodType,
> = {
  fields?: Fields<Input>;
  hidden?: readonly Hidden[];
  limit?: Bucket;
  method: M;
  path: Path;
  returns: Returns;
  status?: 201;
  summary: string;
} & ([ParamKeys<Path>] extends [never]
  ? unknown
  : { fields: Record<ParamKeys<Path>, z.ZodType> });

type Decided<
  Name extends ActionName,
  Input extends z.ZodObject,
  Details extends ToolDetails<Name> = ToolDetails<Name>,
> = Action<Name, Input, Details> & {
  agents: ForAgents<Input>;
  chats: InChats<Name, Input>;
};

type Answered<
  Name extends ActionName,
  Returns extends z.ZodType,
> = Returns extends z.ZodUndefined
  ? ToolDetails<Name>
  : ToolDetails<Name> & z.output<Returns>;

export type Operation<
  Name extends ActionName,
  Input extends z.ZodObject,
  M extends Method,
  Path extends string,
  Hidden extends Field<Input>,
  Returns extends z.ZodType,
> = {
  commands: readonly Command<z.infer<Returns>, Field<Input>>[];
  route: Route<Input, M, Path, Hidden, Returns>;
} & (
  | (Decided<Name, Input, Answered<Name, Returns>> & {
      route: { answer?: never };
    })
  | (Decided<Name, Input> & {
      route: {
        answer: (
          by: By,
          details: ToolDetails<Name>
        ) => Promise<z.output<Returns>>;
      };
    })
);

export function operation<
  const Name extends ActionName,
  Input extends z.ZodObject<Record<ShownArg<Name>, z.ZodType>>,
  const M extends Method,
  const Path extends string,
  Returns extends z.ZodType,
  const Hidden extends Field<Input> = never,
>(definition: Operation<Name, Input, M, Path, Hidden, Returns>) {
  return definition;
}

export function handRouted<
  const Name extends ActionName,
  Input extends z.ZodObject<Record<ShownArg<Name>, z.ZodType>>,
>(
  definition: Decided<Name, Input> & {
    commands: readonly Pick<ListedCommand, 'name'>[];
  }
) {
  return definition;
}
