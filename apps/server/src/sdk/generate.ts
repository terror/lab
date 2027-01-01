import { type Schema, groups, type routedCommands } from '../http/commands';

type Routed = Awaited<ReturnType<typeof routedCommands>>[number];

type Parameter = Routed['command']['parameters'][number];

// What the client does itself, as `lab` does.
const own = [
  {
    about: 'See the messages of a chat',
    call: '(input: { chat: number }) => client.read(input.chat)',
    command: ['chats', 'read'],
    name: 'chat_read',
  },
  {
    about: 'See the models you can use',
    call: '() => client.models()',
    command: ['models'],
    name: 'model_list',
  },
];

function camel(text: string) {
  return text.replaceAll(/[_-](\w)/g, (_, letter: string) =>
    letter.toUpperCase()
  );
}

function nounOf(name: string) {
  return name.split('_')[0] ?? '';
}

function methodOf(name: string) {
  return camel(name.slice(nounOf(name).length + 1));
}

function indented(text: string, spaces: number) {
  return text.replaceAll(/^(?=.)/gm, ' '.repeat(spaces));
}

function key(name: string) {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
}

function union(types: readonly string[]) {
  return [...new Set(types)].join(' | ');
}

export function typeOf(schema: Schema = {}): string {
  const { additionalProperties, items, properties, required, type } = schema;

  if (schema.const !== undefined) {
    return JSON.stringify(schema.const);
  }

  if (schema.enum) {
    return union(schema.enum.map((value) => JSON.stringify(value)));
  }

  const choices = schema.anyOf ?? schema.oneOf;

  if (choices) {
    return union(choices.map(typeOf));
  }

  if (Array.isArray(type)) {
    return union(type.map((one) => typeOf({ ...schema, type: one })));
  }

  switch (type) {
    case 'array': {
      return `Array<${typeOf(items)}>`;
    }
    case 'boolean':
    case 'null':
    case 'string': {
      return type;
    }
    case 'integer':
    case 'number': {
      return 'number';
    }
    case 'object': {
      if (!properties) {
        return `Record<string, ${typeof additionalProperties === 'object' ? typeOf(additionalProperties) : 'unknown'}>`;
      }

      const fields = Object.entries(properties).map(
        ([name, field]) =>
          `${key(name)}${required?.includes(name) ? '' : '?'}: ${typeOf(field)}`
      );

      return `{ ${fields.join('; ')} }`;
    }
    case undefined:
    default: {
      return 'unknown';
    }
  }
}

function object(fields: readonly string[]) {
  return fields.length > 0 ? `{ ${fields.join(', ')} }` : '{}';
}

function valueOf({ default: usual, name }: Parameter) {
  return usual === null ? `input.${name}` : `input.${name} ?? ${usual}`;
}

function callOf({ command, fields }: Routed, result: string) {
  const { method, parameters, path, set } = command;

  const sent = (place: string) =>
    parameters
      .filter((parameter) => parameter.place === place)
      .map((parameter) => `${key(parameter.field)}: ${valueOf(parameter)}`);

  const inPath = sent('path');

  const query = sent('query');

  const body = [
    ...Object.entries(set).map(
      ([name, value]) => `${key(name)}: ${JSON.stringify(value)}`
    ),
    ...sent('body'),
  ];

  const given = [
    ...(method === 'GET' ? [] : [`body: ${object(body)}`]),
    ...(inPath.length > 0 ? [`path: ${object(inPath)}`] : []),
    ...(query.length > 0 ? [`query: ${object(query)}`] : []),
  ];

  const takes = parameters.map(
    (parameter) =>
      `  /** ${parameter.about}. */\n  ${parameter.name}${parameter.default === null ? '' : '?'}: ${typeOf(fields.get(parameter.field)?.schema).replace(' | null', '')};\n`
  );

  const optional = parameters.every((parameter) => parameter.default !== null);

  const taken =
    takes.length > 0
      ? `input: {\n${takes.join('')}}${optional ? ' = {}' : ''}`
      : '';

  return `(${taken}) =>\n  client.run<${result}>('${method}', '${path}'${given.length > 0 ? `, ${object(given)}` : ''})`;
}

export function generateSdk(client: string, routed: readonly Routed[]) {
  const names = new Map<string, string>();

  const resultOf = ({ answer, command: { name } }: Routed) => {
    if (!answer?.type) {
      return 'void';
    }

    const type = typeOf(answer);

    const same = `${nounOf(name)} ${type}`;

    const result = names.get(same) ?? camel(`_${name}`);

    names.set(same, result);

    return result;
  };

  const listed = [
    ...routed
      .filter(({ command }) => command.name !== 'sdk_get')
      .map((one) => ({ ...one.command, call: callOf(one, resultOf(one)) })),
    ...own.map((one) => ({ ...one, asks: null })),
  ].toSorted((a, b) => a.name.localeCompare(b.name));

  // Commands say what to type in a terminal.
  const worded = (text: string) =>
    text.replaceAll(/`lab ([^`]+)`/g, (typed, words: string) => {
      const same = listed.find(({ command }) => command.join(' ') === words);

      return same
        ? `\`lab.${groups[nounOf(same.name)]}.${methodOf(same.name)}()\``
        : typed;
    });

  const written = [...new Set(listed.map(({ name }) => nounOf(name)))].map(
    (noun) => {
      const methods = listed
        .filter(({ name }) => nounOf(name) === noun)
        .map(
          ({ about, asks, call, name }) =>
            `/** ${about}.${asks ? ` ${asks}` : ''} */\n${methodOf(name)}: ${call},\n`
        );

      return `${groups[noun]}: {\n${indented(methods.join(''), 2)}},\n`;
    }
  );

  const types = [...names].map(
    ([same, name]) =>
      `export type ${name} = ${same.slice(same.indexOf(' ') + 1)};\n`
  );

  return `// Made by Lab with \`lab sdk\`. Run it again after an update instead of
// changing this file.

${client}
${types.join('\n')}
export function connect(account: Account = savedAccount()) {
  const client = new Client(account);

  return {
    /** Ask Lab something, and wait for its answer. */
    ask: (content: string, options?: AskOptions) =>
      client.ask(content, options),
${indented(worded(written.join('')), 4)}  };
}

export type Lab = ReturnType<typeof connect>;
`;
}
