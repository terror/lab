import type { MiddlewareHandler } from 'hono';
import { describeRoute, resolver } from 'hono-openapi';
import type { z } from 'zod';

export const COMMAND_HEADER = 'lab-command';

export type ListedCommand = {
  about: string;
  asks?: string;
  name: `${string}_${string}`;
  options?: Readonly<Record<string, number>>;
  set?: Readonly<Record<string, boolean | null | number | string>>;
  takes?: Readonly<Record<string, string>>;
};

export type Command<Data, Field extends string = string> = Omit<
  ListedCommand,
  'set' | 'takes'
> & {
  set?: Partial<Pick<NonNullable<ListedCommand['set']>, Field>>;
  show: (data: Data, params: Record<string, string>) => string;
  takes?: Partial<Pick<NonNullable<ListedCommand['takes']>, Field>>;
};

export function commands<Output extends z.ZodType>(
  summary: string,
  output: Output,
  ...offered: readonly Command<z.infer<Output>>[]
): MiddlewareHandler {
  const described = describeRoute({
    responses: {
      200: {
        content: { 'application/json': { schema: resolver(output) } },
        description: 'Done',
      },
    },
    summary,
    'x-commands': offered.map(({ about, asks, name, options, set, takes }) => ({
      about,
      asks,
      name,
      options,
      set,
      takes,
    })),
  });

  const answer: MiddlewareHandler = async (c, next) => {
    await next();

    const wanted = c.req.header(COMMAND_HEADER);

    const command = offered.find(({ name }) => name === wanted);

    if (!command || !c.res.ok) {
      return;
    }

    const body = await c.res.text();

    // Tests check that it is what the route declares.
    const data = (body ? JSON.parse(body) : undefined) as z.infer<Output>;

    c.res = c.text(command.show(data, c.req.param()), 200);
  };

  return Object.assign(answer, described, { output });
}
