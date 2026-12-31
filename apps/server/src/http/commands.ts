import type { Hono } from 'hono';
import { generateSpecs } from 'hono-openapi';

import type { ListedCommand } from './command';

type Schema = { description?: string; type?: string };

type Operation = {
  parameters?: {
    description?: string;
    in: 'path' | 'query';
    name: string;
    schema: Schema;
  }[];
  requestBody?: {
    content: Record<
      string,
      { schema: { properties?: Record<string, Schema> } }
    >;
  };
  'x-commands'?: ListedCommand[];
};

const groups: Readonly<Record<string, string>> = {
  chat: 'chats',
  schedule: 'schedules',
};

const ownWords: Readonly<Record<string, string[]>> = {
  chat_search: ['search'],
};

function words(name: string) {
  const [noun = '', ...verb] = name.split('_');

  const group = groups[noun];

  if (!group) {
    throw new Error(`${name} needs a group`);
  }

  return verb.join() === 'list' ? [group] : [group, verb.join('-')];
}

type Field = { place: 'body' | 'path' | 'query'; schema: Schema };

function fieldsOf({ parameters = [], requestBody }: Operation) {
  const body = requestBody?.content['application/json']?.schema.properties;

  const fields = new Map<string, Field>();

  for (const { description, in: place, name, schema } of parameters) {
    fields.set(name, { place, schema: { ...schema, description } });
  }

  for (const [name, schema] of Object.entries(body ?? {})) {
    fields.set(name, { place: 'body', schema });
  }

  return fields;
}

function parametersOf(command: ListedCommand, operation: Operation) {
  const fields = fieldsOf(operation);

  const { options = {}, takes = {} } = command;

  const named = [
    ...Object.entries(takes),
    ...Object.keys(options).map((option) => [option, option] as const),
  ];

  return named.map(([field, name]) => {
    const { place, schema } = fields.get(field) ?? {};

    if (!place || !schema?.description || !schema.type) {
      throw new Error(`${command.name} can’t describe ${field}`);
    }

    return {
      about: schema.description,
      default: options[field] ?? null,
      field,
      kind: schema.type,
      name,
      place,
    };
  });
}

export async function listCommands(app: Hono) {
  const { paths } = await generateSpecs(app, { includeEmptyPaths: true });

  return Object.entries(paths)
    .flatMap(([path, item]) =>
      Object.entries(item as Record<string, Operation>).flatMap(
        ([method, operation]) =>
          (operation['x-commands'] ?? []).map((command) => ({
            about: command.about,
            asks: command.asks ?? null,
            command: ownWords[command.name] ?? words(command.name),
            method: method.toUpperCase(),
            name: command.name,
            parameters: parametersOf(command, operation),
            path: path.replace(/^\/api\//, ''),
            set: command.set ?? {},
          }))
      )
    )
    .toSorted((a, b) => a.name.localeCompare(b.name));
}
