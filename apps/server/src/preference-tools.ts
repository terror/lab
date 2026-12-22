import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  bool,
  obj,
  oneOf,
  opt,
  failure,
  labTool,
  text,
  userDocs,
} from '@lab/harness';
import {
  CHAT_SORTS,
  THEMES,
  type Preferences,
  defaultPreferences,
} from '@lab/harness/preferences';

import { requireOwner } from './records';

function describe({
  chatSort,
  lineNumbers,
  theme,
}: Omit<Preferences, 'hints'>) {
  return `theme ${theme}, code block line numbers ${lineNumbers ? 'on' : 'off'}, chats sorted by ${chatSort}`;
}

const preferencesUpdate = labTool({
  name: 'preferences_update',
  description:
    "Change the user's Lab settings: the color theme, line numbers in code blocks, and how chats are sorted in the sidebar. Only the fields you pass change.",
  parameters: obj({
    chat_sort: opt(
      oneOf(CHAT_SORTS, {
        description: 'Sort chats by recent activity, creation date, or title.',
      })
    ),
    line_numbers: opt(
      bool({ description: 'Show line numbers in code blocks.' })
    ),
    theme: opt(oneOf(THEMES, { description: 'The color theme.' })),
  }),
  execute: async (args, api, context) => {
    const change: Partial<Preferences> = {
      ...(args.chat_sort && { chatSort: args.chat_sort }),
      ...(args.line_numbers !== undefined && {
        lineNumbers: args.line_numbers,
      }),
      ...(args.theme && { theme: args.theme }),
    };

    if (Object.keys(change).length === 0) {
      return failure('Pass at least one setting to change.');
    }

    const key = await requireOwner(api.conversationId);

    const updated = await api.commit(async (tx) => {
      const doc = await tx.doc(userDocs.preferences, key, null);

      Object.assign(doc, change);

      const { chatSort, lineNumbers, theme } = doc;

      return { chatSort, lineNumbers, theme };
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
      const current =
        (await read.snapshot(
          userDocs.preferences,
          await requireOwner(conversationId),
          context
        )) ?? defaultPreferences;

      return `The user's settings: ${describe(current)}. Change them with preferences_update when the user asks.`;
    }),
  ],
  tools: [preferencesUpdate],
});
