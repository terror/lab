import { conversationTitle } from '@lab/protocol/chats';
import { libraryKinds } from '@lab/protocol/details';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { openApp } from '../artifacts/answers';
import { commands } from '../http/command';
import { table } from '../http/table';
import { searchText, validator } from '../http/validator';
import { savedTask } from '../schedules/answers';
import { searchEverything } from './service';

const EXCERPT = 80;

const query = validator(
  'query',
  z.object({ q: searchText.describe('Words to look for') })
);

const chatSearch = commands(
  'Search chats, projects, files, apps and scheduled tasks',
  z.object({
    apps: z.array(openApp),
    chats: z.array(
      z.object({
        entryId: z.number().nullable(),
        id: z.number(),
        projectId: z.number().nullable(),
        readable: z.boolean(),
        snippet: z
          .array(z.object({ match: z.boolean(), text: z.string() }))
          .nullable(),
        title: z.string().nullable(),
        updatedAt: z.string(),
      })
    ),
    files: z.array(
      z.object({
        createdAt: z.string(),
        id: z.number(),
        kind: z.enum(libraryKinds),
        name: z.string(),
        size: z.number(),
      })
    ),
    projects: z.array(
      z.object({ chats: z.number(), id: z.number(), name: z.string() })
    ),
    schedules: z.array(savedTask),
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
