import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { HTTPException } from 'hono/http-exception';
import { stream } from 'hono/streaming';
import { validator } from 'hono/validator';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

import { openCommands } from './commands';
import { openHomes } from './homes';
import { openProcesses } from './processes';

export type { CommandEvent } from './commands';

const MISSING = 44;

const READ = `[ -e "$1" ] || exit ${MISSING}; exec head -c "$2" -- "$1"`;

const WRITE = 'umask 077; mkdir -p -- "$(dirname -- "$1")" && cat > "$1"';

const REMOVE = 'rm -rf -- "$1"';

function valid<T extends z.ZodType>(schema: T) {
  return (value: unknown): z.output<T> => {
    const { data, error, success } = schema.safeParse(value);

    if (!success) {
      throw new HTTPException(400, { message: z.prettifyError(error) });
    }

    return data;
  };
}

const text = z.string().refine((value) => !value.includes('\0'));

const path = text.min(1).max(4_096);

const computer = validator(
  'param',
  valid(z.object({ name: z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/) }))
);

const command = validator(
  'param',
  valid(
    z.object({
      id: z.uuid(),
      name: z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/),
    })
  )
);

function same(a: string, b: string) {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];

  return left.byteLength === right.byteLength && timingSafeEqual(left, right);
}

export function openComputers({
  root,
  separate,
  token,
}: {
  root: string;
  separate: boolean;
  token: string;
}) {
  const homes = openHomes(root, separate);

  const processes = openProcesses(separate);

  const commands = openCommands(processes);

  return new Hono()
    .get('/health', (c) => c.body(null, 204))
    .use(bearerAuth({ verifyToken: (given) => same(given, token) }))
    .get('/computers/:name', computer, (c) => {
      const home = homes.find(c.req.valid('param').name);

      return c.json({
        computer: home
          ? {
              createdAt: home.createdAt.toISOString(),
              running: processes.running(home),
            }
          : null,
      });
    })
    .delete('/computers/:name', computer, (c) => {
      const home = homes.find(c.req.valid('param').name);

      if (home) {
        commands.end(home);
        processes.end(home);
        homes.remove(home);
        processes.clean(home);
      }

      return c.body(null, 204);
    })
    .post('/computers/:name/stop', computer, (c) => {
      const home = homes.find(c.req.valid('param').name);

      if (home) {
        commands.end(home);
        processes.end(home);
      }

      return c.body(null, 204);
    })
    .post(
      '/computers/:name/commands',
      computer,
      validator(
        'json',
        valid(
          z.object({
            command: text,
            cwd: path,
            env: z.record(z.string(), text).default({}),
            timeoutMs: z.number().int().positive(),
          })
        )
      ),
      (c) => {
        const home = homes.open(c.req.valid('param').name);

        return c.json({ id: commands.start(home, c.req.valid('json')) });
      }
    )
    .get('/computers/:name/commands/:id', command, (c) => {
      const { id, name } = c.req.valid('param');

      const home = homes.find(name);

      const events = home && commands.follow(home, id);

      if (!events) {
        return c.body(null, 404);
      }

      return stream(c, async (output) => {
        for await (const event of events) {
          if (output.aborted) {
            return;
          }

          await output.write(`${JSON.stringify(event)}\n`);
        }
      });
    })
    .delete('/computers/:name/commands/:id', command, (c) => {
      const { id, name } = c.req.valid('param');

      const home = homes.find(name);

      if (home) {
        commands.kill(home, id);
      }

      return c.body(null, 204);
    })
    .get(
      '/computers/:name/file',
      computer,
      validator(
        'query',
        valid(z.object({ limit: z.coerce.number().int().positive(), path }))
      ),
      async (c) => {
        const home = homes.open(c.req.valid('param').name);

        const { limit, path: target } = c.req.valid('query');

        const { error, exitCode, output } = await processes.script(home, READ, [
          target,
          String(limit),
        ]);

        if (exitCode === MISSING) {
          return c.body(null, 404);
        }

        if (exitCode !== 0) {
          throw new HTTPException(400, { message: error() });
        }

        return c.body(new Uint8Array(output));
      }
    )
    .put(
      '/computers/:name/file',
      computer,
      validator('query', valid(z.object({ path }))),
      async (c) => {
        const home = homes.open(c.req.valid('param').name);

        const { error, exitCode } = await processes.script(
          home,
          WRITE,
          [c.req.valid('query').path],
          new Uint8Array(await c.req.arrayBuffer())
        );

        if (exitCode !== 0) {
          throw new HTTPException(400, { message: error() });
        }

        return c.body(null, 204);
      }
    )
    .delete(
      '/computers/:name/file',
      computer,
      validator('query', valid(z.object({ path }))),
      async (c) => {
        const home = homes.find(c.req.valid('param').name);

        if (home) {
          await processes.script(home, REMOVE, [c.req.valid('query').path]);
        }

        return c.body(null, 204);
      }
    );
}

export type Computers = ReturnType<typeof openComputers>;
