import { conversationTitle } from '@lab/protocol/chats';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { commands } from '../http/command';
import { table } from '../http/table';
import { searchText, validator } from '../http/validator';
import { searchEverything } from './service';

const EXCERPT = 80;

const query = validator(
  'query',
  z.object({ q: searchText.describe('Words to look for') })
);

const chatSearch = commands(
  'Search chats, projects, files, apps and scheduled tasks',
  z.object({
    chats: z.array(
      z.object({
        id: z.number(),
        snippet: z.array(z.object({ text: z.string() })).nullable(),
        title: z.string().nullable(),
      })
    ),
  }),
  {
    about: 'Search your chats',
    name: 'chat_search',
    show: ({ chats }) =>
      table(
        ['Chat', 'Title', 'Match'],
        chats.map(({ id, snippet, title }) => [
          String(id),
          conversationTitle(title),
          excerpt(snippet ?? []),
        ]),
        'No chats match'
      ),
    takes: { q: 'words' },
  }
);

function excerpt(snippet: readonly { text: string }[]) {
  const text = snippet
    .map((segment) => segment.text)
    .join('')
    .trim()
    .replaceAll(/\s+/g, ' ');

  return Array.from(
    new Intl.Segmenter().segment(text),
    ({ segment }) => segment
  )
    .slice(0, EXCERPT)
    .join('');
}

const search = new Hono()
  .use(requireUser)
  .get('/', chatSearch, query, async (c) =>
    c.json(await searchEverything(c.get('user').id, c.req.valid('query').q))
  );

export default search;
