import {
  actionTool,
  failure,
  once,
  requestApproval,
  text,
  unsafe,
  whenApproved,
} from '@lab/harness';
import type { ApprovalRequest, ToolDetails } from '@lab/protocol/details';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireOwner } from '../core/records';
import { refused } from '../http/refused';
import { approve } from '../transcript/outside';
import type { Action, ActionName } from './action';

const approvals = { always: requestApproval, outside: approve };

type Question<Name extends ActionName> = {
  done?: ToolDetails<Name>;
  request: ApprovalRequest;
  when: keyof typeof approvals;
};

type Approved<Name extends ActionName, Input extends z.ZodObject> = {
  asks: (
    ownerId: string,
    input: z.output<Input>
  ) => Promise<Question<Name> | null>;
  declined: string;
};

export function toolInput<Input extends z.ZodObject>(input: Input) {
  const { $schema: _, ...schema } = z.toJSONSchema(input, {
    io: 'input',
    override: ({ jsonSchema }) => {
      if (jsonSchema.maximum === Number.MAX_SAFE_INTEGER) {
        delete jsonSchema.maximum;
      }
    },
  });

  return unsafe<z.input<Input>>({ ...schema, additionalProperties: false });
}

function missing(error: unknown) {
  return error instanceof HTTPException && error.status === 404;
}

export function agentTool<Name extends ActionName, Input extends z.ZodObject>(
  action: Action<Name, Input>,
  approved?: Approved<Name, Input>
) {
  const { input, name, run, say } = action;

  return actionTool<Name>({
    callers: approved ? ['model'] : ['model', 'tools'],
    name,
    parameters: toolInput(input),
    execute: async (args, api, context) => {
      const parsed = input.safeParse(args);

      if (!parsed.success) {
        return failure(
          parsed.error.issues.map(({ message }) => message).join('\n')
        );
      }

      try {
        const ownerId = await requireOwner(api.conversationId);

        const question = approved
          ? (
              await once(api, 'question', context, async () => ({
                question: await approved.asks(ownerId, parsed.data),
              }))
            ).question
          : null;

        return await whenApproved(
          question
            ? approvals[question.when](api, context, question.request)
            : Promise.resolve(undefined),
          approved?.declined ?? '',
          async () => {
            const key = await once(api, 'key', context, async () =>
              crypto.randomUUID()
            );

            const { details } = await once(api, 'result', context, () =>
              run({ key, ownerId }, parsed.data).then(
                (done) => ({ details: done }),
                (error: unknown) => {
                  if (question?.done && missing(error)) {
                    return { details: question.done };
                  }

                  throw error;
                }
              )
            );

            return { details, output: text(say(details)) };
          }
        );
      } catch (error) {
        return refused(error);
      }
    },
  });
}
