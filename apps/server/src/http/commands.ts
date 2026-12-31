import type { Hono } from 'hono';
import { generateSpecs } from 'hono-openapi';

import type { Command } from './command';

type Schema = { default?: unknown; description?: string; enum?: string[]; maximum?: number; minimum?: number; type?: string };

type Operation = {
  parameters?: { in: 'path' | 'query'; name: string; required?: boolean; schema: Schema }[];
  requestBody?: { content: Record<string, { schema: { properties?: Record<string, Schema>; required?: string[] } }> };
  'x-commands'?: Command[];
};

const groups: Record<string, string> = {
  chat: 'chats',
  model: 'models',
  person: 'people',
  schedule: 'schedules',
};

function words(name: string) {
  const [noun = '', ...verb] = name.split('_');

  const group = groups[noun] ?? noun;

  return verb.join('-') === 'list' ? [group] : [group, verb.join('-')];
}

function fields({ parameters = [], requestBody }: Operation) {
  const body = requestBody?.content['application/json']?.schema;

  return new Map<string, { place: 'body' | 'path' | 'query'; schema: Schema }>([
    ...parameters.map(({ in: place, name, schema }) => [name, { place, schema }] as const),
    ...Object.entries(body?.properties ?? {}).map(([name, schema]) => [name, { place: 'body', schema }] as const),
  ]);
}

export async function listCommands(app: Hono) {
  const { paths } = await generateSpecs(app, { includeEmptyPaths: true });

  return Object.entries(paths)
    .flatMap(([path, item]) =>
      Object.entries(item as Record<string, Operation>).flatMap(([method, operation]) => {
        const known = fields(operation);

        return (operation['x-commands'] ?? []).map(({ options = [], set = {}, takes = {}, ...command }) => ({
          ...command,
          command: words(command.name),
          method: method.toUpperCase(),
          parameters: [...Object.entries(takes), ...options.map((name) => [name, name] as const)].map(([field, name]) => {
            const found = known.get(field);

            if (!found) {
              throw new Error(`${command.name} takes ${field}, which its route doesn’t have`);
            }

            const { place, schema } = found;

            return { about: schema.description ?? '', choices: schema.enum ?? [], default: schema.default ?? null, field, name, option: !(field in takes), place, schema, type: schema.type ?? 'string' };
          }),
          path: path.replace(/^\/api\//, ''),
          set,
        }));
      })
    )
    .toSorted((a, b) => a.name.localeCompare(b.name));
}
