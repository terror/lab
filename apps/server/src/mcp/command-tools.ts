import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import type { listCommands } from '../http/commands';
import { changingTool, readOnlyTool } from './tool';

type Listed = Awaited<ReturnType<typeof listCommands>>[number];

function filled({ parameters, path, set }: Listed, input: Record<string, unknown>) {
  const given = parameters.map(({ field, name, place }) => ({ field, place, value: input[name] })).filter(({ value }) => value !== undefined);

  const at = (wanted: string) => given.filter(({ place }) => place === wanted).map(({ field, value }) => [field, value] as const);

  const query = new URLSearchParams(at('query').map(([field, value]) => [field, String(value)]));

  const address = at('path').reduce((made, [field, value]) => made.replace(`{${field}}`, encodeURIComponent(String(value))), path);

  return { body: { ...Object.fromEntries(at('body')), ...set }, url: `/api/${address}${query.size > 0 ? `?${query}` : ''}` };
}

export function commandTools(app: Hono, commands: Listed[]) {
  return commands
    .filter(({ agents }) => agents !== 'never')
    .map((listed) => {
      const properties = Object.fromEntries(listed.parameters.map(({ about, name, schema }) => [name, { ...schema, ...(about && { description: about }) }]));

      const required = listed.parameters.filter(({ option }) => !option).map(({ name }) => name);

      const input = z.fromJSONSchema({ properties, required, type: 'object' }) as z.ZodObject;

      const send = async (user: unknown, args: Record<string, unknown>) => {
        const { body, url } = filled(listed, args);

        const response = await app.request(url, {
          headers: { accept: 'text/plain', 'content-type': 'application/json' },
          method: listed.method,
          ...(!['DELETE', 'GET'].includes(listed.method) && { body: JSON.stringify(body) }),
        }, { caller: { user } });

        const text = await response.text();

        if (!response.ok) {
          throw new HTTPException(response.status as 400, { message: JSON.parse(text).error });
        }

        return text;
      };

      const definition = { description: `${listed.about}.`, input, name: listed.name };

      return listed.agents === 'read'
        ? readOnlyTool({ ...definition, run: send })
        : changingTool({ ...definition, run: async ({ user }, args) => send(user, args) });
    }) as ((server: McpServer, caller: never) => void)[];
}
