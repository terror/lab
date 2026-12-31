import type { MiddlewareHandler } from 'hono';
import { describeRoute, resolver } from 'hono-openapi';
import type { z } from 'zod';

export type Command = {
  about: string;
  agents: 'change' | 'never' | 'read';
  asks?: string;
  name: `${string}_${string}`;
  options?: readonly string[];
  set?: Record<string, boolean | number | string>;
  takes?: Record<string, string>;
};

export function command<Output extends z.ZodType>(
  commands: Command | readonly Command[],
  output: Output,
  show: (data: z.infer<Output>) => string
): MiddlewareHandler {
  const listed = [commands].flat() as Command[];

  const described = describeRoute({
    operationId: listed[0]?.name,
    responses: {
      200: {
        content: { 'application/json': { schema: resolver(output) } },
        description: 'Done',
      },
    },
    summary: listed.map(({ about }) => about).join('. '),
    'x-commands': listed,
  });

  const render: MiddlewareHandler = async (c, next) => {
    await next();

    if (c.req.header('accept') !== 'text/plain' || !c.res.ok) {
      return;
    }

    const data = c.res.status === 204 ? undefined : await c.res.json();

    c.res = c.text(show(output.parse(data)));
  };

  return Object.assign(render, described);
}

export function columns(
  headings: readonly string[],
  rows: readonly (readonly string[])[],
  empty: string
) {
  if (rows.length === 0) {
    return empty;
  }

  const widths = headings.map((heading, column) =>
    Math.max(...[headings, ...rows].map((row) => Bun.stringWidth(row[column] ?? '')), heading.length)
  );

  return [headings, ...rows]
    .map((row) =>
      row
        .map((cell, column) => cell + ' '.repeat((widths[column] ?? 0) - Bun.stringWidth(cell) + 2))
        .join('')
        .trimEnd()
    )
    .join('\n');
}
