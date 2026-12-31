import {
  type ConversationId,
  type Tx,
  defineEntry,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';
import { arr, obj, oneOf, str } from '@earendil-works/pi-schema';
import { readDetails } from '@lab/protocol/details';
import {
  PLAN_LIMIT,
  PLAN_STATUSES,
  type Plan,
  type PlanStep,
  STEP_LENGTH,
} from '@lab/protocol/plan';

import { pages } from '../pages';
import { templates } from '../prompts';
import { conversationDoc } from './docs';
import { failure, text } from './results';
import { labTool, trimmed } from './tool';

export const PlanDoc = conversationDoc<Plan>('lab.plan', () => ({
  author: 'agent',
  callId: null,
  steps: [],
}));

const PlanEntry = defineEntry<Plan>('lab.plan-edit');

function listing(steps: readonly PlanStep[]) {
  if (steps.length === 0) {
    return 'The plan has no steps.';
  }

  const lines = steps.map(
    ({ status, text: step }, index) => `${index + 1}. [${status}] ${step}`
  );

  return `The plan:\n${lines.join('\n')}`;
}

function prompt({ author, steps }: Plan) {
  const edited = author === 'user';

  return templates.plan({
    edited,
    listing: edited || steps.length > 0 ? listing(steps) : null,
  });
}

async function shownPlan(
  tx: Tx,
  conversationId: ConversationId
): Promise<string | null | undefined> {
  for await (const items of pages((cursor) =>
    tx.scanEntries({ conversationId }, 100, cursor)
  )) {
    const [latest] = items.flatMap(({ model }) => {
      const [message] = model ?? [];

      return message?.role === 'system' && message.sections?.plan !== undefined
        ? [message.sections.plan]
        : [];
    });

    if (latest !== undefined) {
      return latest;
    }
  }

  return undefined;
}

async function planBefore(
  tx: Tx,
  conversationId: ConversationId
): Promise<Plan> {
  for await (const items of pages((cursor) =>
    tx.scanEntries({ conversationId }, 100, cursor)
  )) {
    const [latest] = items.flatMap((entry): Plan[] => {
      if (PlanEntry.is(entry)) {
        return [entry.data];
      }

      const [message] = entry.model ?? [];

      if (
        message?.role !== 'toolResult' ||
        message.toolName !== 'plan_update' ||
        message.isError
      ) {
        return [];
      }

      const details = readDetails('plan_update', message.details);

      return details
        ? [
            {
              author: 'agent',
              callId: message.toolCallId,
              steps: details.steps,
            },
          ]
        : [];
    });

    if (latest !== undefined) {
      return latest;
    }
  }

  return PlanDoc.definition.initial();
}

export async function rewindPlan(tx: Tx, conversationId: ConversationId) {
  Object.assign(
    await tx.doc(PlanDoc, conversationId),
    await planBefore(tx, conversationId)
  );
}

function sameSteps(steps: readonly PlanStep[], others: readonly PlanStep[]) {
  return (
    steps.length === others.length &&
    steps.every(
      ({ status, text: step }, index) =>
        status === others[index]?.status && step === others[index].text
    )
  );
}

export async function editPlan(
  tx: Tx,
  conversationId: ConversationId,
  { base, steps }: { base: PlanStep[]; steps: PlanStep[] }
): Promise<'missing' | 'saved' | 'stale'> {
  const doc = await tx.doc(PlanDoc, conversationId);

  if (doc.callId === null) {
    return 'missing';
  }

  if (!sameSteps(doc.steps, base)) {
    return 'stale';
  }

  const undone =
    (await shownPlan(tx, conversationId)) ===
    prompt({ ...doc, author: 'agent', steps });

  const edited: Plan = {
    author: undone ? 'agent' : 'user',
    callId: doc.callId,
    steps,
  };

  Object.assign(doc, edited);

  await tx.appendEntry(PlanEntry, conversationId, { data: edited });

  return 'saved';
}

const planUpdate = labTool({
  name: 'plan_update',
  callers: ['model'],
  replay: 'safe',
  prepareArguments: (args: { steps: PlanStep[] }) => ({
    ...args,
    steps: Array.isArray(args.steps)
      ? args.steps.map((step) => trimmed(step, ['text']))
      : args.steps,
  }),
  parameters: obj({
    steps: arr(
      obj({
        status: oneOf(PLAN_STATUSES, {
          description:
            'pending before you start it, active while you work on it, done once it is finished.',
        }),
        text: str({
          description: 'What the step does, in a few words.',
          maxLength: STEP_LENGTH,
          minLength: 1,
        }),
      }),
      { description: 'The whole plan, in order.', maxItems: PLAN_LIMIT }
    ),
  }),
  execute: async ({ steps }, api, context) => {
    const edited = await api.commit(async (tx) => {
      const doc = await tx.doc(PlanDoc, api.conversationId);

      if (
        doc.author === 'user' &&
        (await shownPlan(tx, api.conversationId)) !== prompt(doc)
      ) {
        return listing(doc.steps);
      }

      doc.author = 'agent';
      doc.callId = api.callId;
      doc.steps = steps;

      return undefined;
    }, context);

    if (edited !== undefined) {
      return failure(
        `The user edited the plan since you last saw it, so your update was not saved. ${edited}\n\nFollow their plan, and keep their changes if you update it again.`
      );
    }

    return { details: { steps }, output: text('Updated the plan.') };
  },
});

export const plan = defineExtension({
  name: 'lab.plan',
  sections: [
    section(
      'plan',
      async ({ conversationId, read }, context) =>
        prompt(
          (await read.snapshot(PlanDoc, conversationId, context)) ??
            PlanDoc.definition.initial()
        ),
      { tag: false }
    ),
  ],
  tools: [planUpdate],
});
