import type { ShownArg, ToolDetails } from '@lab/protocol/details';
import type { ParamKeys } from 'hono/types';
import type { z } from 'zod';

import type { Bucket } from '../core/rate';
import type { Command, ListedCommand } from '../http/command';
import type { Action, ActionName, By } from './action';
import type { InChats } from './agent-tool';

export type Method = 'delete' | 'patch' | 'post';

export type Field<Input extends z.ZodObject> = keyof z.input<Input> & string;

// How people or an outside agent give a field, where it differs from how Lab's
// agent does.
type Fields<Input extends z.ZodObject> = {
  [K in Field<Input>]?: z.ZodType<z.output<Input>[K]>;
};

// What an agent connected from outside may do. It has no approval cards, so
// `asks` tells it when to ask.
export type ForAgents<Input extends z.ZodObject> =
  | {
      about?: string;
      asks: string | false;
      fields?: Fields<Input>;
      limit?: Bucket;
      only?: readonly Field<Input>[];
    }
  // It has no tool of its own, but an agent may run these of its commands.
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

// What it does has to give back all that its route says it answers.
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
      // What people get back, where it isn't what was done. A screen that shows
      // a whole list gets the new one.
      route: {
        answer: (
          by: By,
          details: ToolDetails<Name>
        ) => Promise<z.output<Returns>>;
      };
    })
);

// Something a person, Lab's agent, an outside agent and `lab` can all do. Each
// has to be decided on here, so none gets in by being forgotten.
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

// One whose route is written by hand, because people give it other fields, get
// more back than an agent does or do several of these at once. Its commands are
// the ones on that route, or none when only agents need it.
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
