import { userDocs } from '@lab/harness';
import {
  FONTS,
  FONT_SIZE,
  defaultPreferences,
} from '@lab/protocol/preferences';
import { HINT_LIMIT, preferencesSchema } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { changeUserDoc, readUserDoc } from '../core/user-docs';
import { commands } from '../http/command';
import { table } from '../http/table';
import { validator } from '../http/validator';

const change = validator(
  'json',
  preferencesSchema
    .omit({ hints: true })
    .extend({
      chatSort: preferencesSchema.shape.chatSort.describe(
        'What to sort by: activity, created or title'
      ),
      codeFont: preferencesSchema.shape.codeFont.describe(
        'Font for code: system, or one on your device'
      ),
      followUp: preferencesSchema.shape.followUp.describe(
        'steer changes the current answer, queue sends after it'
      ),
      font: preferencesSchema.shape.font.describe(
        `Font for everything else: ${FONTS.join(', ')}, or one on your device`
      ),
      fontSize: preferencesSchema.shape.fontSize.describe(
        `Size of text in pixels, from ${FONT_SIZE.min} to ${FONT_SIZE.max}`
      ),
      theme: preferencesSchema.shape.theme.describe('system, light or dark'),
      welcome: z.literal('seen'),
    })
    .partial()
    .refine(
      (value) => Object.values(value).some((field) => field !== undefined),
      'Nothing to change'
    )
);

const hint = validator('json', z.object({ id: z.string().min(1).max(64) }));

async function current(ownerId: string) {
  return preferencesSchema.parse({
    ...defaultPreferences,
    ...(await readUserDoc(userDocs.preferences, ownerId)),
  });
}

const listed = z.object({ preferences: preferencesSchema });

function shown({ preferences: saved }: z.infer<typeof listed>) {
  return table(
    ['Setting', 'Now'],
    [
      ['theme', saved.theme],
      ['font', saved.font],
      ['code-font', saved.codeFont],
      ['font-size', String(saved.fontSize)],
      ['line-numbers', saved.lineNumbers ? 'on' : 'off'],
      ['sort-chats', saved.chatSort],
      ['follow-up', saved.followUp],
    ],
    ''
  );
}

const preferenceList = commands('See your settings', listed, {
  about: 'See your settings',
  name: 'setting_list',
  show: shown,
});

const preferenceChange = commands(
  'Change your settings',
  listed,
  {
    about: 'Set the font for code',
    name: 'setting_code_font',
    show: shown,
    takes: { codeFont: 'font' },
  },
  {
    about: 'Set what a message does while Lab answers',
    name: 'setting_follow_up',
    show: shown,
    takes: { followUp: 'choice' },
  },
  {
    about: 'Set the font',
    name: 'setting_font',
    show: shown,
    takes: { font: 'font' },
  },
  {
    about: 'Set the size of text',
    name: 'setting_font_size',
    show: shown,
    takes: { fontSize: 'size' },
  },
  {
    about: 'Hide line numbers in code',
    name: 'setting_hide_line_numbers',
    set: { lineNumbers: false },
    show: shown,
  },
  {
    about: 'Show line numbers in code',
    name: 'setting_show_line_numbers',
    set: { lineNumbers: true },
    show: shown,
  },
  {
    about: 'Set how your chats are sorted',
    name: 'setting_sort_chats',
    show: shown,
    takes: { chatSort: 'order' },
  },
  {
    about: 'Set the colors',
    name: 'setting_theme',
    show: shown,
    takes: { theme: 'theme' },
  }
);

const preferences = new Hono()
  .use(requireUser)
  .get('/', preferenceList, async (c) =>
    c.json({ preferences: await current(c.get('user').id) })
  )
  .patch('/', preferenceChange, change, async (c) => {
    await changeUserDoc(userDocs.preferences, c.get('user').id, (doc) => {
      Object.assign(doc, c.req.valid('json'));
    });

    return c.json({ preferences: await current(c.get('user').id) });
  })
  .post('/hints', hint, async (c) => {
    const { id } = c.req.valid('json');

    const fresh = await changeUserDoc(
      userDocs.preferences,
      c.get('user').id,
      (doc) => {
        const seen = doc.hints ?? [];

        if (seen.includes(id) || seen.length >= HINT_LIMIT) {
          return false;
        }

        doc.hints = [...seen, id];

        return true;
      }
    );

    return c.json({ fresh, preferences: await current(c.get('user').id) });
  });

export default preferences;
