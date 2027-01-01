import type { ShownArg } from '@lab/protocol/details';
import type { ParamKeys } from 'hono/types';
import type { z } from 'zod';

import type { Bucket } from '../core/rate';
import type { Command } from '../http/command';
import type { Action, ActionName } from './action';
import type { InChats } from './agent-tool';

export type Method = 'delete' | 'patch' | 'post';

export type Field<Input extends z.ZodObject> = keyof z.input<Input> & string;

// What an agent connected from outside may do. It has no approval cards, so
// `asks` tells it when to ask.
export type ForAgents<Input extends z.ZodObject> =
  | {
      about?: string;
      asks: string;
      fields?: readonly Field<Input>[];
      limit?: Bucket;
    }
  | { withheld: string };

type Route<
  Input extends z.ZodObject,
  M extends Method,
  Path extends string,
  Hidden extends Field<Input>,
  Returns extends z.ZodType,
> = {
  // How people give a field, where it differs from how an agent does.
  fields?: { [K in Field<Input>]?: z.ZodType<z.output<Input>[K]> };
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

export type Operation<
  Name extends ActionName,
  Input extends z.ZodObject,
  M extends Method,
  Path extends string,
  Hidden extends Field<Input>,
  Returns extends z.ZodType,
> = Action<Name, Input> & {
  agents: ForAgents<Input>;
  chats: InChats<Name, Input>;
  commands: readonly Command<z.infer<Returns>, Field<Input>>[];
  route: Route<Input, M, Path, Hidden, Returns>;
};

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
