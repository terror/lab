import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { mcpDescriptions } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { ANSWER_LENGTH, isToolName } from '@lab/protocol/details';
import { modelSchema } from '@lab/protocol/schemas';
import { toolPolicy } from '@lab/protocol/tools';
import { desc, eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { chatState, running } from '../chats/activity';
import { answerAsks, ask } from '../chats/asks';
import { chatFailure } from '../chats/ending';
import { stopAnswer, submitMessage } from '../chats/messages';
import { planStep, readPlan } from '../chats/plan';
import { retryAnswer } from '../chats/retry';
import { createChat, requestTitle } from '../chats/start';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { privateChat } from '../core/records';
import { env } from '../env';
import { extensions } from '../extensions';
import { flushHistory } from '../history/pipeline';
import { found } from '../http/found';
import { checkRate } from '../http/limits';
import { plainText } from '../http/validator';
import {
  chosenChange,
  defaultModel,
  listModels,
  sameModel,
} from '../models/models';
import { latestMessage } from '../transcript/message-entry';
import { changingTool, readOnlyTool } from './tool';

const ANSWER_SHOWN = 40_000;

const MESSAGES = 50;

const POLL_MS = 250;

const WAIT_SECONDS = 45;

const withheldTools = extensions
  .flatMap(({ tools = [] }) => tools)
  .filter(({ name }) => isToolName(name) && toolPolicy[name].withheld);

const chat = z
  .number()
  .int()
  .positive()
  .describe('The id chat_start gave you.');

const message = plainText.trim().min(1);

const model = modelSchema
  .optional()
  .describe('A model from model_list. Leave it out to use the usual one.');

type Ask = NonNullable<ReturnType<typeof ask>>;

async function agentChat(ownerId: string, id: number): Promise<Conversation> {
  const table = schema.conversation;

  const [row] = await db
    .select({ agent: table.agent, id: table.id })
    .from(table)
    .where(privateChat(ownerId, toConversationId(id)));

  const { agent, id: chatId } = found(row, 'Chat not found');

  if (agent === null) {
    throw new HTTPException(403, {
      message:
        'Only chats started by a coding agent can be used from here. Start one with chat_start.',
    });
  }

  return found(
    await harness().conversation(chatId, BACKGROUND_CONTEXT),
    'Chat not found'
  );
}

function address(id: ConversationId) {
  return new URL(`/c/${id}`, env.LAB_ORIGIN).href;
}

async function asksIn(id: ConversationId) {
  const { unanswered } = await chatState(id);

  return unanswered.flatMap((call) => ask(call) ?? []);
}

async function busy(id: ConversationId) {
  const { activity } = await chatState(id);

  return (
    activity === 'running' ||
    (activity !== 'asking' && (await running()).has(id))
  );
}

async function waitFor(id: ConversationId) {
  const end = Date.now() + WAIT_SECONDS * 1000;

  while (await busy(id)) {
    if (Date.now() >= end) {
      return false;
    }

    await Bun.sleep(POLL_MS);
  }

  return true;
}

async function latestAnswer(id: ConversationId) {
  await flushHistory();

  const table = schema.messageText;

  const rows = await db
    .select({ role: table.role, text: table.text })
    .from(table)
    .where(eq(table.conversationId, id))
    .orderBy(desc(table.entryId))
    .limit(MESSAGES);

  const asked = rows.findIndex(({ role }) => role === 'user');

  const text = rows
    .slice(0, asked < 0 ? undefined : asked)
    .toReversed()
    .map((row) => row.text)
    .join('\n\n');

  return text.length > ANSWER_SHOWN
    ? `${text.slice(0, ANSWER_SHOWN)}\n\n[Cut at ${ANSWER_SHOWN} characters. Read the rest with trace_step.]`
    : text;
}

function described(asked: Ask, id: ConversationId) {
  switch (asked.kind) {
    case 'approval':
      return [
        `Lab needs the user’s approval: ${asked.action}`,
        ...asked.summary,
        `Only the user can approve or decline this, at ${address(id)}`,
      ].join('\n');
    case 'location':
      return `Lab asks where the user is. Only the user can answer this, at ${address(id)}`;
    case 'question':
      return [
        `Lab asks: ${asked.question}`,
        ...asked.options.map((option) => `- ${option}`),
        `Answer with chat_answer and call ${asked.callId}`,
      ].join('\n');
    default:
      return assertNever(asked);
  }
}

async function working(conversation: Conversation) {
  const [{ calls }, plan, asked] = await Promise.all([
    chatState(conversation.id),
    readPlan(conversation.id),
    latestMessage(conversation),
  ]);

  const since = asked?.model?.[0]?.timestamp;

  const step = planStep(plan?.steps ?? []);

  const tools = new Set(
    calls
      .filter(({ status }) => status === 'running' || status === 'sleeping')
      .map(({ name }) => name)
  );

  return [
    since === undefined
      ? 'Lab is still working.'
      : `Lab is still working, ${Math.round((Date.now() - since) / 1000)} seconds after the last message.`,
    step && `Step ${step.index} of ${step.count}: ${step.label}`,
    tools.size > 0 && `Running now: ${[...tools].join(', ')}`,
    'Call chat_wait again, or chat_stop to stop it.',
  ]
    .filter(Boolean)
    .join('\n');
}

async function progress(conversation: Conversation) {
  const { id } = conversation;

  if (!(await waitFor(id))) {
    return working(conversation);
  }

  const [answer, asked, { queued }, failure] = await Promise.all([
    latestAnswer(id),
    asksIn(id),
    chatState(id),
    chatFailure(id),
  ]);

  const stopped = asked.length === 0 && (failure !== null || queued);

  return [
    answer,
    ...asked.map((item) => described(item, id)),
    stopped &&
      `Lab stopped before finishing${failure === null ? '' : ` (${failure})`}. Call chat_retry to try again.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

const modelList = readOnlyTool({
  name: 'model_list',
  description: mcpDescriptions.modelList,
  input: z.object({}),
  run: async () => {
    const [{ models }, usual] = await Promise.all([
      listModels(),
      defaultModel(),
    ]);

    return models
      .map((listed) =>
        [
          `${listed.name} · provider ${listed.provider} · id ${listed.id}`,
          `thinking ${listed.thinkingLevels.join(', ')}`,
          usual && sameModel(usual.model, listed) && 'used by default',
        ]
          .filter(Boolean)
          .join(' · ')
      )
      .join('\n');
  },
});

const chatStart = changingTool({
  name: 'chat_start',
  description: mcpDescriptions.chatStart,
  input: z.object({ message, model }),
  run: async ({ agent, user }, { message: content, model: wanted }) => {
    checkRate('agentMessages', user.id);

    const id = await createChat(user.id, {
      change: {
        ...(await chosenChange(wanted)),
        tools: { remove: withheldTools },
      },
      draft: {
        attachments: [],
        content,
        writer: { kind: 'agent', name: agent },
      },
    });

    return `Started chat ${id} at ${address(id)}\nCall chat_wait for the answer.`;
  },
});

const chatSend = changingTool({
  name: 'chat_send',
  description: mcpDescriptions.chatSend,
  input: z.object({
    chat,
    message,
    now: z
      .boolean()
      .default(false)
      .describe(
        'Say it while Lab is still answering, instead of after it finishes.'
      ),
  }),
  run: async ({ agent, user }, { chat: id, message: content, now }) => {
    const conversation = await agentChat(user.id, id);

    checkRate('agentMessages', user.id);

    await submitMessage(
      conversation,
      { attachments: [], content, writer: { kind: 'agent', name: agent } },
      now ? 'steer' : 'followUp'
    );

    return 'Sent. Call chat_wait for the answer.';
  },
});

const chatWait = readOnlyTool({
  name: 'chat_wait',
  description: mcpDescriptions.chatWait({ seconds: WAIT_SECONDS }),
  input: z.object({ chat }),
  run: async (user, { chat: id }) => progress(await agentChat(user.id, id)),
});

const chatAnswer = changingTool({
  name: 'chat_answer',
  description: mcpDescriptions.chatAnswer,
  input: z.object({
    answer: z.string().trim().min(1).max(ANSWER_LENGTH),
    call: z.string().min(1).max(200).describe('The call from chat_wait.'),
    chat,
  }),
  run: async ({ user }, { answer, call, chat: id }) => {
    const conversation = await agentChat(user.id, id);

    const asked = (await asksIn(conversation.id)).find(
      ({ callId }) => callId === call
    );

    if (asked?.kind !== 'question') {
      throw new HTTPException(403, {
        message: asked
          ? `Only the user can answer this, at ${address(conversation.id)}`
          : 'This is no longer waiting for an answer.',
      });
    }

    checkRate('agentMessages', user.id);

    await answerAsks(user, conversation, [{ answer, callId: call }], {
      ownerId: user.id,
      shared: false,
    });

    return 'Answered. Call chat_wait for what Lab does next.';
  },
});

const chatStop = changingTool({
  name: 'chat_stop',
  description: mcpDescriptions.chatStop,
  input: z.object({ chat }),
  run: async ({ user }, { chat: id }) => {
    const conversation = await agentChat(user.id, id);

    await stopAnswer(user.id, conversation);

    await requestTitle(conversation);

    return 'Stopped.';
  },
});

const chatRetry = changingTool({
  name: 'chat_retry',
  description: mcpDescriptions.chatRetry,
  input: z.object({ chat, model }),
  run: async ({ user }, { chat: id, model: wanted }) => {
    const conversation = await agentChat(user.id, id);

    checkRate('agentMessages', user.id);

    await retryAnswer(user.id, conversation, wanted);

    return 'Trying again. Call chat_wait for the answer.';
  },
});

export const chatTools = [
  chatAnswer,
  chatRetry,
  chatSend,
  chatStart,
  chatStop,
  chatWait,
  modelList,
];
