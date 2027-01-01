import type { Context } from '@earendil-works/chord/context';
import type { JsonValue } from '@earendil-works/chord/json';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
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
import type { Action, ActionName, By } from './action';

const approvals = { always: requestApproval, outside: approve };

type Before<Name extends ActionName> = {
  approval?: { request: ApprovalRequest; when: keyof typeof approvals };
  done?: ToolDetails<Name>;
  given?: JsonValue;
};

type Options<Name extends ActionName, Input extends z.ZodObject> = {
  before: (
    by: Omit<By, 'key'>,
    input: z.output<Input>
  ) => Promise<Before<Name>>;
  declined?: string;
  gone?: string;
  hint?: string;
  note?: string;
};

type Asks<Name extends ActionName, Input extends z.ZodObject> = Pick<
  Options<Name, Input>,
  'before'
> & { declined: string };

type NeverAsks<Name extends ActionName, Input extends z.ZodObject> = {
  before?: (
    ...given: Parameters<Options<Name, Input>['before']>
  ) => Promise<Before<Name> & { approval?: never }>;
  // Why it doesn't have to.
  unasked: string;
};

// What Lab's own agent needs before it may do something in a person's chat.
export type InChats<Name extends ActionName, Input extends z.ZodObject> = (
  | Asks<Name, Input>
  | NeverAsks<Name, Input>
) &
  Pick<Options<Name, Input>, 'gone' | 'hint' | 'note'> & {
    // For when the agent has to give more than a person does.
    input?: z.ZodObject;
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

function trimmed(input: z.ZodObject, args: object) {
  const fields: Record<string, z.ZodType> = input.shape;

  return Object.fromEntries(
    Object.entries(args).map(([name, value]) => {
      if (typeof value !== 'string') {
        return [name, value];
      }

      const field = fields[name]?.safeParse(value);

      return [name, field?.success ? field.data : value.trim()];
    })
  );
}

function missing(error: unknown, gone?: string) {
  return (
    error instanceof HTTPException &&
    error.status === 404 &&
    (gone === undefined || error.message === gone)
  );
}

async function prepared<Name extends ActionName>(
  api: ToolExecutionApi,
  context: Context,
  before: () => Promise<Before<Name>>
) {
  const saved = await api.memo<Before<Name>>('before', context);

  if (saved) {
    return saved;
  }

  return api.memo('before', await before(), context);
}

export function agentTool<Name extends ActionName, Input extends z.ZodObject>(
  action: Action<Name, Input>,
  { before, declined, gone, hint, note }: Partial<Options<Name, Input>> = {}
) {
  const { input, name, run, say } = action;

  return actionTool<Name>({
    callers: declined ? ['model'] : ['model', 'tools'],
    name,
    note,
    parameters: toolInput(input),
    prepareArguments: (args) =>
      typeof args === 'object' && args !== null ? trimmed(input, args) : args,
    execute: async (args, api, context) => {
      const checked = input.strict().safeParse(args);

      if (!checked.success) {
        return failure(
          checked.error.issues.map(({ message }) => message).join('\n')
        );
      }

      const parsed = input.parse(args);

      try {
        const asking = {
          chatId: api.conversationId,
          ownerId: await requireOwner(api.conversationId),
        };

        const { approval, done, given } = before
          ? await prepared(api, context, () => before(asking, parsed))
          : {};

        return await whenApproved(
          approval
            ? approvals[approval.when](api, context, approval.request)
            : Promise.resolve(undefined),
          declined ?? '',
          async () => {
            const key = await once(api, 'key', context, async () =>
              crypto.randomUUID()
            );

            const by = { ...asking, key };

            try {
              const { details } = await once(api, 'result', context, () =>
                run(by, given === undefined ? parsed : input.parse(given)).then(
                  (result) => ({ details: result }),
                  (error: unknown) => {
                    if (done && missing(error, gone)) {
                      return { details: done };
                    }

                    throw error;
                  }
                )
              );

              const said = await say(details, by);

              return {
                details,
                output: text(hint ? `${said}\n\n${hint}` : said),
              };
            } catch (error) {
              return refused(error);
            }
          }
        );
      } catch (error) {
        return refused(error);
      }
    },
  });
}

export function chatTool<Name extends ActionName, Input extends z.ZodObject>({
  chats,
  ...action
}: Action<Name, Input> & {
  chats: InChats<Name, Input>;
}) {
  const { input = action.input, ...options } = chats;

  return agentTool({ ...action, input: input as Input }, options);
}
