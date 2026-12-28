import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  bool,
  int,
  obj,
  oneOf,
  opt,
  failure,
  labTool,
  str,
  text,
  userDocs,
} from '@lab/harness';
import {
  CHAT_SORTS,
  FONTS,
  FONT_NAME,
  FONT_SIZE,
  THEMES,
  type Preferences,
  type Setting,
  defaultPreferences,
} from '@lab/protocol/preferences';

import { requireOwner } from '../core/records';

function describe({
  chatSort,
  codeFont,
  font,
  fontSize,
  lineNumbers,
  theme,
}: Pick<Preferences, Setting>) {
  return Object.values({
    theme: `theme ${theme}`,
    font: `font ${font}`,
    codeFont: `code font ${codeFont}`,
    fontSize: `font size ${fontSize}px`,
    lineNumbers: `code block line numbers ${lineNumbers ? 'on' : 'off'}`,
    chatSort: `chats sorted by ${chatSort}`,
  } satisfies Record<Setting, string>).join(', ');
}

const preferencesUpdate = labTool({
  name: 'preferences_update',
  description:
    "Change the user's Lab settings: the color theme, the font and its size, the code font, line numbers in code blocks, and how chats are sorted in the sidebar. Only the fields you pass change.",
  callers: ['model', 'tools'],
  parameters: obj({
    chat_sort: opt(
      oneOf(CHAT_SORTS, {
        description: 'Sort chats by recent activity, creation date, or title.',
      })
    ),
    code_font: opt(
      str({
        description:
          'The font for code: "system", or the name of a font on the user\'s device.',
      })
    ),
    font: opt(
      str({
        description: `The font for everything else: ${FONTS.join(', ')}, or the name of a font on the user's device.`,
      })
    ),
    font_size: opt(
      int({
        description: `The size of message text in pixels. Everything scales with it. The default is ${FONT_SIZE.default}.`,
        maximum: FONT_SIZE.max,
        minimum: FONT_SIZE.min,
      })
    ),
    line_numbers: opt(
      bool({ description: 'Show line numbers in code blocks.' })
    ),
    theme: opt(oneOf(THEMES, { description: 'The color theme.' })),
  }),
  execute: async (args, api, context) => {
    const given = {
      chatSort: args.chat_sort,
      codeFont: args.code_font,
      font: args.font,
      fontSize: args.font_size,
      lineNumbers: args.line_numbers,
      theme: args.theme,
    } satisfies Record<Setting, unknown>;

    const change: Partial<typeof given> = Object.fromEntries(
      Object.entries(given).filter(([, value]) => value !== undefined)
    );

    if (Object.keys(change).length === 0) {
      return failure('Pass at least one setting to change.');
    }

    if (
      [change.codeFont, change.font].some(
        (name) => name !== undefined && !FONT_NAME.test(name)
      )
    ) {
      return failure('Pass a font name without quotes or commas.');
    }

    const key = await requireOwner(api.conversationId);

    const updated = await api.commit(async (tx) => {
      const doc = await tx.doc(userDocs.preferences, key, null);

      Object.assign(doc, change);

      const { chatSort, codeFont, font, fontSize, lineNumbers, theme } = {
        ...defaultPreferences,
        ...doc,
      };

      return { chatSort, codeFont, font, fontSize, lineNumbers, theme };
    }, context);

    return {
      details: { change, preferences: updated },
      output: text(
        `Changed ${Object.keys(change).join(', ')}. The user's settings are now: ${describe(updated)}.`
      ),
    };
  },
});

export const preferences = defineExtension({
  name: 'lab.preferences',
  sections: [
    section('preferences', async ({ conversationId, read }, context) => {
      const current = {
        ...defaultPreferences,
        ...(await read.snapshot(
          userDocs.preferences,
          await requireOwner(conversationId),
          context
        )),
      };

      return `The user's settings: ${describe(current)}. Change them with preferences_update when the user asks.`;
    }),
  ],
  tools: [preferencesUpdate],
});
