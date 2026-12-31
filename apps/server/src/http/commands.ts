import type { Hono } from 'hono';
import { generateSpecs } from 'hono-openapi';

import type { ListedCommand } from './command';

export type Schema = {
  additionalProperties?: Schema | boolean;
  anyOf?: Schema[];
  const?: unknown;
  description?: string;
  enum?: unknown[];
  items?: Schema;
  oneOf?: Schema[];
  properties?: Record<string, Schema>;
  required?: string[];
  type?: string | string[];
};

type Operation = {
  parameters?: {
    description?: string;
    in: 'path' | 'query';
    name: string;
    schema: Schema;
  }[];
  requestBody?: {
    content: Record<string, { schema: Schema }>;
  };
  responses?: Record<string, { content?: Record<string, { schema: Schema }> }>;
  'x-commands'?: ListedCommand[];
};

export const groups: Readonly<Record<string, string>> = {
  app: 'apps',
  chat: 'chats',
  connector: 'connectors',
  document: 'documents',
  library: 'library',
  memory: 'memory',
  model: 'models',
  person: 'people',
  project: 'projects',
  schedule: 'schedules',
  sdk: 'sdk',
  setting: 'settings',
  skill: 'skills',
  trash: 'trash',
  usage: 'usage',
};

const ownWords: Readonly<Record<string, string[]>> = {
  chat_search: ['search'],
  sdk_get: ['sdk'],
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

function kindOf(schema: Schema | undefined) {
  const type =
    schema?.type ?? schema?.anyOf?.find((one) => one.type !== 'null')?.type;

  return typeof type === 'string' ? type : undefined;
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

    const kind = kindOf(schema);

    if (!place || !schema?.description || !kind) {
      throw new Error(`${command.name} can’t describe ${field}`);
    }

    return {
      about: schema.description.replace(/\.$/, ''),
      default: options[field] ?? null,
      field,
      kind,
      name,
      place,
    };
  });
}

function filled(path: string, set: ListedCommand['set'] = {}) {
  const given = Object.entries(set);

  const inPath = given.filter(([field]) => path.includes(`{${field}}`));

  return {
    path: inPath.reduce(
      (address, [field, value]) => address.replace(`{${field}}`, String(value)),
      path.replace(/^\/api\//, '')
    ),
    set: Object.fromEntries(given.filter((entry) => !inPath.includes(entry))),
  };
}

export async function routedCommands(app: Hono) {
  const { paths } = await generateSpecs(app, { includeEmptyPaths: true });

  return Object.entries(paths)
    .flatMap(([path, item]) =>
      Object.entries(item as Record<string, Operation>).flatMap(
        ([method, operation]) =>
          (operation['x-commands'] ?? []).map((command) => ({
            answer:
              operation.responses?.[200]?.content?.['application/json']?.schema,
            command: {
              about: command.about,
              asks: command.asks ?? null,
              command: ownWords[command.name] ?? words(command.name),
              method: method.toUpperCase(),
              name: command.name,
              parameters: parametersOf(command, operation),
              ...filled(path, command.set),
            },
            fields: fieldsOf(operation),
            route: `${method.toUpperCase()} ${path.replaceAll(/\{(\w+)\}/g, ':$1')}`,
          }))
      )
    )
    .toSorted((a, b) => a.command.name.localeCompare(b.command.name));
}

// Raise it when an older `lab` would run a command wrong. One that only has a
// new kind of value or method is left out by an older `lab` on its own.
export const COMMANDS_VERSION = 1;

export async function listCommands(app: Hono) {
  const routed = await routedCommands(app);

  return routed.map(({ command }) => command);
}
