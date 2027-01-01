import type { ToolDetails } from '@lab/protocol/details';
import {
  type Context,
  Hono,
  type MiddlewareHandler,
  type TypedResponse,
} from 'hono';
import type { BlankEnv, ParamKeys, ToSchema } from 'hono/types';
import { z } from 'zod';

import type { User } from '../account/auth';
import { commands } from '../http/command';
import { rateLimit } from '../http/limits';
import { validator } from '../http/validator';
import { type ActionName, byPerson } from './action';
import type { Field, Method, Operation } from './operation';

type Body<
  Input extends z.ZodObject,
  Path extends string,
  Hidden extends string,
> = Omit<z.input<Input>, Hidden | ParamKeys<Path>>;

type Given<
  Input extends z.ZodObject,
  Path extends string,
  Hidden extends string,
> = keyof Body<Input, Path, Hidden> extends never
  ? object
  : { json: Body<Input, Path, Hidden> };

type Answer<
  Name extends ActionName,
  Returns extends z.ZodType,
> = Returns extends z.ZodUndefined
  ? TypedResponse<null, 204, 'body'>
  : TypedResponse<ToolDetails<Name>, 200 | 201, 'json'>;

type Env = { Variables: { user: User } };

export function routed<
  Name extends ActionName,
  Input extends z.ZodObject,
  M extends Method,
  Path extends string,
  Hidden extends Field<Input>,
  Returns extends z.ZodType,
>({
  commands: offered,
  input,
  route,
  run,
}: Operation<Name, Input, M, Path, Hidden, Returns>) {
  const { limit, method, path, returns, status = 200, summary } = route;

  const hidden: readonly string[] = route.hidden ?? [];

  const fields = Object.entries<z.ZodType>({
    ...input.shape,
    ...route.fields,
  }).filter(([field]) => !hidden.includes(field));

  const inPath = new Set(path.match(/(?<=:)\w+/g));

  const params = fields.filter(([field]) => inPath.has(field));

  const body = fields.filter(([field]) => !inPath.has(field));

  const handlers: MiddlewareHandler[] = [
    commands(summary, returns, ...offered),
    ...(limit ? [rateLimit(limit)] : []),
    ...(params.length > 0
      ? [validator('param', z.object(Object.fromEntries(params)))]
      : []),
    ...(body.length > 0
      ? [validator('json', z.object(Object.fromEntries(body)))]
      : []),
  ];

  const app = new Hono<Env>().on(
    method.toUpperCase(),
    [path],
    ...handlers,
    async (c: Context<Env>) => {
      const given = (from: 'json' | 'param') =>
        c.req.valid(from as never) as object | undefined;

      const details = await run(byPerson(c.get('user').id), {
        ...given('json'),
        ...given('param'),
      } as z.output<Input>);

      return returns instanceof z.ZodUndefined
        ? c.body(null, 204)
        : c.json(details, status);
    }
  );

  // Hono can't work out the types of a route it is given this way.
  return app as unknown as Hono<
    BlankEnv,
    ToSchema<M, Path, Given<Input, Path, Hidden>, Answer<Name, Returns>>
  >;
}
