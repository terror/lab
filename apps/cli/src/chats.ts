import { MESSAGE_KIND } from '@lab/protocol/schemas';
import { z } from 'zod';

import { answerOf, follow } from './answer';
import type { Commands } from './command';
import { numbered, table } from './format';
import { type Lab, call, chatAddress } from './lab';
import { modelKey } from './models';

const PAGE = '100';

const messageSchema = z.object({
  author: z.object({ name: z.string() }).optional(),
  text: z.string().default(''),
});

type Api = Awaited<ReturnType<Lab['api']>>;

async function newestEntry(api: Api, id: string) {
  const { items } = await call(
    api.conversations[':id'].entries.$get({
      param: { id },
      query: { limit: '1', order: 'descending' },
    })
  );

  return items[0]?.id ?? 0;
}

async function send(
  api: Api,
  content: string,
  chat: string | undefined,
  model: ReturnType<typeof modelKey> | undefined
) {
  if (chat === undefined) {
    const { id } = await call(
      api.conversations.$post({ json: { attachments: [], content, model } })
    );

    return { after: 0, id };
  }

  const param = { id: chat };

  const after = await newestEntry(api, chat);

  if (model) {
    await call(api.conversations[':id'].model.$put({ json: model, param }));
  }

  await call(
    api.conversations[':id'].messages.$post({
      json: { attachments: [], content },
      param,
    })
  );

  return { after, id: numbered(chat) };
}

export const chats = {
  'ask MESSAGE...': {
    flags: { chat: 'CHAT', model: 'MODEL' },
    run: async function* ({ args, flags: { chat, model }, lab }) {
      const piped = args.at(-1) === '-';

      const content = [
        (piped ? args.slice(0, -1) : args).join(' '),
        piped ? await lab.input() : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const api = await lab.api();

      const { after, id } = await send(
        api,
        content,
        typeof chat === 'string' ? chat : undefined,
        typeof model === 'string' ? modelKey(model) : undefined
      );

      const events = await api.conversations[':id'].events.$get({
        param: { id: String(id) },
        query: {},
      });

      yield* follow(id, events as unknown as Response, after);

      yield `\n\n${await chatAddress(id)}`;
    },
    summary: 'Ask Lab something. End with `-` to add what you pipe in',
  },
  chats: {
    flags: { limit: 'COUNT' },
    run: async ({ flags: { limit }, lab }) => {
      const api = await lab.api();

      const { conversations } = await call(
        api.conversations.$get({
          query: { limit: typeof limit === 'string' ? limit : '20' },
        })
      );

      return table(
        ['Chat', 'Title', ''],
        conversations.map(({ id, running, title, unread, waiting }) => {
          const news = unread ? 'New' : '';

          const state = running ? 'Answering' : news;

          return [String(id), title ?? 'New chat', waiting ? 'Asking' : state];
        }),
        'No chats yet'
      );
    },
    summary: 'See your latest chats',
  },
  'chats read CHAT': {
    run: async function* ({ args: [id = ''], lab }) {
      const api = await lab.api();

      let minEntryId: string | undefined;

      do {
        const { items, next } = await call(
          api.conversations[':id'].entries.$get({
            param: { id: String(numbered(id)) },
            query: { limit: PAGE, minEntryId, order: 'ascending' },
          })
        );

        for (const entry of items) {
          const message =
            entry.kind === MESSAGE_KIND
              ? messageSchema.safeParse(entry.data).data
              : undefined;

          const answer = answerOf(entry);

          if (message) {
            yield `${message.author?.name ?? 'You'}: ${message.text}\n\n`;
          } else if (answer) {
            yield `Lab: ${answer}\n\n`;
          }
        }

        const last = items.at(-1);

        minEntryId = next && last ? String(last.id + 1) : undefined;
      } while (minEntryId);

      yield await chatAddress(id);
    },
    summary: 'Read a chat',
  },
  'chats delete CHAT': {
    run: async ({ args: [id = ''], lab }) => {
      const api = await lab.api();

      await call(
        api.conversations[':id'].$delete({
          param: { id: String(numbered(id)) },
        })
      );

      return `Moved chat ${id} to the trash`;
    },
    summary: 'Move a chat to the trash',
  },
  'search WORDS...': {
    run: async ({ args, lab }) => {
      const api = await lab.api();

      const found = await call(
        api.search.$get({ query: { q: args.join(' ') } })
      );

      return table(
        ['Chat', 'Title', 'Match'],
        found.chats.map(({ id, snippet, title }) => [
          String(id),
          title ?? 'New chat',
          (snippet || [])
            .map(({ text }) => text)
            .join('')
            .replaceAll(/\s+/g, ' ')
            .slice(0, 80),
        ]),
        'No chats match'
      );
    },
    summary: 'Search your chats',
  },
} satisfies Commands;
