import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { page, userDocs, descriptions } from '@lab/harness';
import { conversationTitle } from '@lab/protocol/chats';
import { z } from 'zod';

import { flushHistory } from '../chats/history';
import { findChats } from '../chats/message-search';
import { type TraceStep, traceChat } from '../chats/trace';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId, toEntryId } from '../core/ids';
import { privateChat } from '../core/records';
import { dayFormat } from '../core/timezone';
import { readUserDoc } from '../core/user-docs';
import { found } from '../http/found';
import { searchText } from '../http/validator';
import { flushUsage } from '../usage/events';
import { flushHelperUsage } from '../usage/helpers';
import { chatSpends } from '../usage/spend';
import { readOnlyTool } from './tool';

const LISTED_CHATS = 50;

const CHECKED_CHATS = 20;

const FAILURES = 10;

const STEPS = 100;

const STEP_LENGTH = 40_000;

const PREVIEW_LENGTH = 400;

const days = {
  after: z.iso
    .date()
    .optional()
    .describe('Only chats with messages on or after this day.'),
  before: z.iso
    .date()
    .optional()
    .describe('Only chats with messages on or before this day.'),
};

const givenId = z.number().int().positive();

const chatId = givenId.describe('The number in the chat’s address, /c/123.');

type Days = { after?: string; before?: string };

async function newestChats(
  ownerId: string,
  { limit, query, ...period }: Days & { limit: number; query?: string }
) {
  await flushHistory();

  const timezone =
    (await readUserDoc(userDocs.profile, ownerId))?.timezone ?? 'UTC';

  const chats = await findChats(ownerId, query, {
    limit: limit + 1,
    period: { ...period, timezone },
  });

  const day = dayFormat(timezone);

  return {
    chats: chats.slice(0, limit).map(({ id, snippet, title, updatedAt }) => ({
      heading: `[${id}] ${conversationTitle(title)} (${day.format(new Date(updatedAt))})`,
      id,
      snippet,
    })),
    more: chats.length > limit,
  };
}

async function readTrace(ownerId: string, id: ConversationId) {
  if ((await db.$count(schema.conversation, privateChat(ownerId, id))) === 0) {
    return undefined;
  }

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  return conversation && traceChat(conversation);
}

async function requireTrace(ownerId: string, chat: number) {
  return found(
    await readTrace(ownerId, toConversationId(chat)),
    'Chat not found'
  );
}

function preview(text: string) {
  if (text.length <= PREVIEW_LENGTH) {
    return text;
  }

  const half = PREVIEW_LENGTH / 2;

  return `${text.slice(0, half)}\n[… ${text.length - PREVIEW_LENGTH} more characters …]\n${text.slice(-half)}`;
}

function heading({ agent, at, facts, id, title }: TraceStep) {
  const name = agent === null ? title : `${agent.title} · ${title}`;

  return [`[${id}] ${name}`, at, ...facts].filter(Boolean).join(' · ');
}

function outline(step: TraceStep) {
  return `${heading(step)}\n${preview(step.text)}`;
}

function joined(blocks: readonly (string | false)[]) {
  return blocks.filter(Boolean).join('\n\n');
}

const chatList = readOnlyTool({
  name: 'chat_list',
  description: descriptions.chatList({ limit: LISTED_CHATS }),
  input: z.object({
    ...days,
    query: searchText.optional().describe('Words or a phrase to look for.'),
  }),
  run: async (user, input) => {
    const { chats, more } = await newestChats(user.id, {
      ...input,
      limit: LISTED_CHATS,
    });

    await Promise.all([flushUsage(), flushHelperUsage()]);

    const spends = await chatSpends(chats.map(({ id }) => id));

    if (chats.length === 0) {
      return 'No matching chats.';
    }

    return joined([
      ...chats.map(
        ({ heading: title, id, snippet }) =>
          `${title} · $${(spends.get(id) ?? 0).toFixed(4)}\n${snippet}`
      ),
      more &&
        `[Only ${LISTED_CHATS} chats are listed. Pass after or before to find others.]`,
    ]);
  },
});

const traceFailures = readOnlyTool({
  name: 'trace_failures',
  description: descriptions.traceFailures({ chats: CHECKED_CHATS }),
  input: z.object(days),
  run: async (user, input) => {
    const { chats, more } = await newestChats(user.id, {
      ...input,
      limit: CHECKED_CHATS,
    });

    const reports = [];

    for (const { heading: title, id } of chats) {
      const steps = (await readTrace(user.id, id)) ?? [];

      const failed = steps.filter((step) => step.failed);

      if (failed.length > 0) {
        reports.push(
          joined([
            `# ${title} · ${failed.length} of ${steps.length} steps failed`,
            ...failed.slice(0, FAILURES).map(outline),
            failed.length > FAILURES &&
              `[Only ${FAILURES} are shown. Call trace_read with failed to see them all.]`,
          ])
        );
      }
    }

    return joined([
      `${reports.length} of ${chats.length} chats had failed steps.`,
      ...reports,
      more &&
        `[Only the newest ${CHECKED_CHATS} chats were checked. Pass before to check older ones.]`,
    ]);
  },
});

const traceRead = readOnlyTool({
  name: 'trace_read',
  description: descriptions.traceRead({ steps: STEPS }),
  input: z.object({
    chat: chatId,
    failed: z.boolean().default(false).describe('Only steps that failed.'),
    offset: z.number().int().min(0).default(0).describe('Steps to skip.'),
  }),
  run: async (user, { chat, failed, offset }) => {
    const steps = (await requireTrace(user.id, chat)).filter(
      (step) => !failed || step.failed
    );

    const end = offset + STEPS;

    return joined([
      `${failed ? 'Failed steps' : 'Steps'}: ${steps.length}`,
      ...steps.slice(offset, end).map(outline),
      end < steps.length && `[Call trace_read with offset ${end} to continue.]`,
    ]);
  },
});

const traceStep = readOnlyTool({
  name: 'trace_step',
  description: descriptions.traceStep({ length: STEP_LENGTH }),
  input: z.object({
    chat: chatId,
    offset: z.number().int().min(0).default(0).describe('Characters to skip.'),
    step: givenId.describe('The step’s id from trace_read.'),
  }),
  run: async (user, { chat, offset, step: stepId }) => {
    const step = found(
      (await requireTrace(user.id, chat)).find(
        (made) => made.id === toEntryId(stepId)
      ),
      'Step not found'
    );

    const { text } = page(step.text, offset, STEP_LENGTH, {
      next: (end) => `Call trace_step with offset ${end} to continue.`,
    });

    return joined([heading(step), text]);
  },
});

export const traceTools = [chatList, traceFailures, traceRead, traceStep];
