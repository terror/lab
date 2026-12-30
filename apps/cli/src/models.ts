import { LOCAL, trialVerdict } from '@lab/protocol/local';

import type { Commands } from './command';
import { table } from './format';
import { type Lab, call } from './lab';

export function modelKey(name: string) {
  const [provider = '', ...id] = name.split('/');

  if (id.length === 0) {
    throw new Error(
      `${name} isn’t a model. Run \`./lab models\` to see their names.`
    );
  }

  return { id: id.join('/'), provider };
}

async function providers(lab: Lab) {
  const api = await lab.api();

  return (await call(api.providers.$get())).providers;
}

async function find(lab: Lab, id: string) {
  const found = (await providers(lab)).find((provider) => provider.id === id);

  if (!found) {
    throw new Error(
      `There is no provider named ${id}. Run \`./lab providers --all\` to see them.`
    );
  }

  return found;
}

export const models = {
  models: {
    run: async ({ lab }) => {
      const api = await lab.api();

      const catalog = await call(api.models.$get());

      const usual = catalog.default;

      return table(
        ['Model', 'Name', 'Context', ''],
        catalog.models.map(({ contextWindow, id, name, provider }) => [
          `${provider}/${id}`,
          name,
          contextWindow.toLocaleString('en-US'),
          usual?.id === id && usual.provider === provider ? 'Default' : '',
        ]),
        'No models yet. Run `./lab providers connect local` to use your own.'
      );
    },
    summary: 'See the models people can use',
  },
  'models default MODEL': {
    run: async ({ args: [name = ''], lab }) => {
      const api = await lab.api();

      await call(api.workspace['default-model'].$put({ json: modelKey(name) }));

      return `New chats use ${name}`;
    },
    summary: 'Choose the model new chats use',
  },
  'models test MODEL': {
    run: async function* ({ args: [name = ''], lab }) {
      const { id, provider } = modelKey(name);

      if (provider !== LOCAL) {
        throw new Error('Only local models can be tested');
      }

      const api = await lab.api();

      yield 'This can take a few minutes…\n';

      yield trialVerdict(
        await call(api.providers.local.try.$post({ json: { id } }))
      );
    },
    summary: 'Check that a local model works with Lab, and how fast',
  },
  providers: {
    flags: { all: true },
    run: async ({ flags, lab }) => {
      const list = await providers(lab);

      return table(
        ['Provider', 'Name', 'For', ''],
        list
          .filter(({ configured }) => configured || flags.all)
          .map(({ configured, id, kindLabel, name }) => [
            id,
            name,
            kindLabel,
            configured ? 'Connected' : '',
          ]),
        'Nothing is connected. Run `./lab providers --all` to see what can be.'
      );
    },
    summary: 'See what’s connected, or everything that can be',
  },
  'providers connect PROVIDER': {
    run: async ({ args: [id = ''], lab }) => {
      const { fields, name } = await find(lab, id);

      const answers = new Map<string, string>();

      for (const {
        id: field,
        label,
        optional,
        placeholder,
        secret,
        value: found,
      } of fields) {
        const usual = found ? `Enter for ${found}` : placeholder;

        const hint = optional ? 'optional' : usual;

        const answer = await lab.ask(
          hint ? `${label} (${hint})` : label,
          secret
        );

        const value = answer || found;

        if (value) {
          answers.set(field, value);
        }
      }

      const { apiKey, ...settings } = Object.fromEntries(answers);

      const api = await lab.api();

      await call(
        api.providers[':id'].$put({
          json: { apiKey, method: 'api_key', settings },
          param: { id },
        })
      );

      return `Connected ${name}`;
    },
    summary: 'Connect a provider, such as `local` for your own models',
  },
  'providers disconnect PROVIDER': {
    run: async ({ args: [id = ''], lab }) => {
      const { name } = await find(lab, id);

      const api = await lab.api();

      await call(api.providers[':id'].$delete({ param: { id } }));

      return `Disconnected ${name}`;
    },
    summary: 'Disconnect a provider and forget its key',
  },
} satisfies Commands;
